import hashlib
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from tooba.fulfillment.models import Production, Shipment
from tooba.payments.models import PaymentNotice, Receipt
from tooba.payments.service import inspect_image, summary
from tooba.shop.checkout import DIGITS, ShopError
from tooba.shop.locks import lock_order
from tooba.shop.models import Order

from . import policy
from .models import Cancellation, CancellationQuote, Refund, SupportContact

QUOTE_AGE = timedelta(minutes=30)
RATE_LABELS = {
    0: "پیش از تولید و آمادهٔ ارسال",
    30: "تولید شروع شده است",
    70: "حداقل یک مرسوله آمادهٔ ارسال است",
}


def support_url():
    username = SupportContact.objects.filter(pk=1).values_list("username", flat=True).first()
    return f"https://t.me/{username}" if username else None


def has_sent(order):
    return order.shipments.filter(status__in=(Shipment.Status.SENT, Shipment.Status.DELIVERED)).exists()


def _rate(order):
    if has_sent(order):
        raise ShopError("حداقل یک مرسوله ارسال شده است. برای پیگیری با پشتیبانی تماس بگیرید.")
    if order.shipments.filter(status=Shipment.Status.READY).exists():
        return 70
    if Production.objects.filter(order=order, status__in=(Production.Status.STARTED, Production.Status.FINISHED)).exists():
        return 30
    return 0


def _amounts(order, rate):
    confirmed = summary(order).paid
    penalty = (order.total * rate + 50) // 100
    return {
        "total": order.total, "paid": confirmed, "rate": rate,
        "penalty": penalty, "refund": max(0, confirmed - penalty),
    }


def _save_quote(order, basis):
    CancellationQuote.objects.filter(order=order).delete()
    return CancellationQuote.objects.create(order=order, basis=basis)


@transaction.atomic
def preview(telegram_id, order_id):
    order = lock_order(Order.objects.filter(pk=order_id, telegram_id=telegram_id))
    if not order:
        raise ShopError("سفارش پیدا نشد.")
    case = policy.current(order)
    if case:
        return case, None
    return None, _save_quote(order, _amounts(order, _rate(order)))


@transaction.atomic
def request_cancellation(telegram_id, quote_id):
    orders = Order.objects.filter(telegram_id=telegram_id).filter(
        Q(pk__in=CancellationQuote.objects.filter(pk=quote_id).values("order_id"))
        | Q(pk__in=Cancellation.objects.filter(pk=quote_id).values("order_id")),
    )
    order = lock_order(orders)
    if not order:
        raise ShopError("این پیش‌نمایش در دسترس نیست. جزئیات سفارش را دوباره باز کنید.")
    case = Cancellation.objects.filter(pk=quote_id, order=order).first() or policy.current(order)
    if case:
        return case, None
    quote = CancellationQuote.objects.filter(pk=quote_id, order=order, created__gte=timezone.now() - QUOTE_AGE).first()
    if not quote:
        raise ShopError("پیش‌نمایش منقضی شده است. محاسبهٔ لغو را دوباره باز کنید.")
    basis = _amounts(order, _rate(order))
    if basis != quote.basis:
        return None, _save_quote(order, basis)
    case = Cancellation.objects.create(id=quote.pk, order=order, requested_basis=basis)
    quote.delete()
    return case, None


def case_basis(case):
    if case.final_basis:
        return case.final_basis
    if case.status == Cancellation.Status.PENDING:
        return _amounts(case.order, case.requested_basis["rate"])
    return case.requested_basis


def customer_case(telegram_id, order_id):
    order = Order.objects.filter(pk=order_id, telegram_id=telegram_id).first()
    if not order:
        raise ShopError("سفارش پیدا نشد.")
    case = order.cancellations.first()
    return case, case_basis(case) if case else None, has_sent(order)


def _require_staff(actor):
    if not (actor.is_active and actor.is_staff):
        raise ShopError("برای این اقدام دسترسی ندارید.")


def _lock_case(case_id, actor):
    _require_staff(actor)
    order_ids = Cancellation.objects.filter(pk=case_id).values("order_id")
    order = lock_order(Order.objects.filter(pk__in=order_ids))
    if not order:
        raise ShopError("درخواست پیدا نشد.")
    return order, Cancellation.objects.get(pk=case_id, order=order)


@transaction.atomic
def review(case_id, actor, decision, note=""):
    order, case = _lock_case(case_id, actor)
    if case.status != Cancellation.Status.PENDING:
        return False
    note = note.strip()
    if len(note) > 500:
        raise ShopError("توضیح باید حداکثر ۵۰۰ نویسه باشد.")
    if decision == "reject":
        if not note:
            raise ShopError("دلیل رد درخواست را وارد کنید.")
        case.status = Cancellation.Status.REJECTED
        text = f"درخواست لغو رد شد و رسیدگی سفارش ادامه دارد. دلیل: {note}"
    elif decision == "approve":
        if has_sent(order):
            raise ShopError("ارسال ثبت شده است. لغو از این مسیر ممکن نیست.")
        if Receipt.objects.filter(installment__order=order, status=Receipt.Status.PENDING).exists():
            raise ShopError("قبل از تأیید لغو، رسیدهای پرداخت در حال بررسی را تعیین تکلیف کنید.")
        case.final_basis = case_basis(case)
        refund = case.final_basis["refund"]
        case.status = Cancellation.Status.REFUND_PENDING if refund else Cancellation.Status.COMPLETED
        text = (f"سفارش لغو شد. مبلغ قابل استرداد {refund:,} تومان و در انتظار بازگشت وجه است."
                if refund else "سفارش لغو شد. طبق محاسبه، مبلغی برای استرداد وجود ندارد.")
    else:
        raise ShopError("تصمیم معتبر نیست.")
    case.reviewed_by = actor
    case.reviewed_at = timezone.now()
    case.review_note = note
    case.save(update_fields=["status", "final_basis", "reviewed_by", "reviewed_at", "review_note"])
    PaymentNotice.enqueue(order, text)
    return True


@transaction.atomic
def record_refund(case_id, actor, actual_amount, reference, evidence):
    order, case = _lock_case(case_id, actor)
    if case.status == Cancellation.Status.COMPLETED:
        return False
    if case.status != Cancellation.Status.REFUND_PENDING:
        raise ShopError("این درخواست در انتظار استرداد نیست.")
    approved_amount = case.final_basis["refund"]
    if type(actual_amount) is not int or actual_amount != approved_amount or approved_amount <= 0:
        raise ShopError("مبلغ انجام‌شده باید با مبلغ مصوب استرداد برابر باشد.")
    reference = "".join(reference.translate(DIGITS).upper().split())
    if not 1 <= len(reference) <= 100:
        raise ShopError("شناسهٔ تراکنش برگشت وجه را وارد کنید.")
    image_type = inspect_image(evidence)
    try:
        with transaction.atomic():
            Refund.objects.create(
                cancellation=case, amount=approved_amount, recorded_by=actor, reference=reference,
                image=evidence, image_type=image_type, digest=hashlib.sha256(evidence).hexdigest(),
            )
    except IntegrityError as error:
        raise ShopError("شناسهٔ تراکنش یا تصویر استرداد قبلاً ثبت شده است.") from error
    case.status = Cancellation.Status.COMPLETED
    case.save(update_fields=["status"])
    PaymentNotice.enqueue(order, f"استرداد {approved_amount:,} تومان ثبت شد. رسید در بخش لغو سفارش قابل مشاهده است.")
    return True


def customer_refund(telegram_id, case_id):
    refund = Refund.objects.filter(cancellation_id=case_id, cancellation__order__telegram_id=telegram_id).first()
    if not refund:
        raise ShopError("رسید استرداد پیدا نشد.")
    return bytes(refund.image), refund.image_type
