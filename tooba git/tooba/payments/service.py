import hashlib
import uuid
import warnings
from dataclasses import dataclass
from io import BytesIO

import jdatetime
from django.db import IntegrityError, transaction
from django.utils import timezone
from PIL import Image, UnidentifiedImageError

from tooba.shop.checkout import ShopError
from tooba.shop.models import Cart, Order, PaymentMethod
from tooba.shop.locks import lock_order

from .models import Installment, LedgerEntry, PaymentDestination, PaymentNotice, Receipt

RECEIPT_STEP = "receipt"
MAX_RECEIPT_BYTES = 5 * 1024 * 1024
MAX_RECEIPT_PIXELS = 16_000_000
MAX_CREDIT = 2_000_000_000_000_000_000


def split_total(total, method):
    count = {PaymentMethod.FULL: 1, PaymentMethod.TWO_PARTS: 2, PaymentMethod.INSTALLMENTS: 3}[method]
    part, remainder = divmod(total, count)
    return [part] * (count - 1) + [part + remainder]


def create_plan(order):
    amounts = split_total(order.total, order.payment_method)
    return Installment.objects.bulk_create([
        Installment(order=order, number=number, amount=value,
                    due_on=timezone.localdate(order.created) if number == 1 else None)
        for number, value in enumerate(amounts, 1)
    ])


def next_jalali_month(day, months):
    base = jdatetime.date.fromgregorian(date=day)
    year, month_index = divmod(base.year * 12 + base.month - 1 + months, 12)
    month = month_index + 1
    last_day = 31 if month <= 6 else 30
    if month == 12 and not jdatetime.date(year, month, 1).isleap():
        last_day = 29
    return jdatetime.date(year, month, min(base.day, last_day)).togregorian()


def jalali_display(day):
    return jdatetime.date.fromgregorian(date=day).strftime("%Y/%m/%d")


def _order_for_customer(telegram_id, order_id):
    order = Order.objects.filter(telegram_id=telegram_id, pk=order_id).first()
    if not order:
        raise ShopError("این سفارش پیدا نشد.")
    return order


def _confirmed_credits(order):
    return list(LedgerEntry.objects.filter(
        receipt__installment__order=order, receipt__status=Receipt.Status.APPROVED,
        kind=LedgerEntry.Kind.CREDIT,
    ).order_by("created", "pk"))


@dataclass(frozen=True)
class PlanRow:
    installment: Installment
    paid: int
    receipt: Receipt | None
    reversal_note: str = ""

    @property
    def remaining(self):
        return self.installment.amount - self.paid


@dataclass(frozen=True)
class PaymentSummary:
    order: Order
    rows: list[PlanRow]
    paid: int
    destination: PaymentDestination | None = None
    refunded: int = 0
    cancelled: bool = False
    paused: bool = False

    @property
    def remaining(self):
        return 0 if self.cancelled else max(0, self.order.total - self.paid)

    @property
    def net_paid(self):
        return self.paid - self.refunded

    @property
    def excess(self):
        return 0 if self.cancelled else max(0, self.paid - self.order.total)

    @property
    def next_row(self):
        return None if self.cancelled else next((row for row in self.rows if row.remaining), None)

    @property
    def pending(self):
        return any(row.receipt and row.receipt.status == Receipt.Status.PENDING for row in self.rows)


def summary(order, *, destination=None):
    from tooba.cancellations.models import Cancellation, Refund
    from tooba.cancellations.policy import CANCELLED, current

    plan = list(order.installments.all())
    if not plan:
        raise ShopError("برنامهٔ پرداخت این سفارش در دسترس نیست.")
    recent_receipts = {}
    for receipt in Receipt.objects.filter(installment__order=order).defer("image"):
        recent_receipts.setdefault(receipt.installment_id, receipt)
    reversals = dict(LedgerEntry.objects.filter(
        receipt_id__in=[r.pk for r in recent_receipts.values() if r.status == Receipt.Status.REVERSED],
        kind=LedgerEntry.Kind.REVERSAL,
    ).values_list("receipt_id", "note"))
    paid = sum(credit.amount for credit in _confirmed_credits(order))
    budget = paid
    rows = []
    for installment in plan:
        covered = min(installment.amount, budget)
        budget -= covered
        receipt = recent_receipts.get(installment.pk)
        rows.append(PlanRow(installment, covered, receipt, reversals.get(receipt.pk, "") if receipt else ""))
    refunded = Refund.objects.filter(cancellation__order=order).values_list("amount", flat=True).first() or 0
    case = current(order)
    return PaymentSummary(order=order, rows=rows, paid=paid, destination=destination,
                          refunded=refunded, cancelled=bool(case and case.status in CANCELLED),
                          paused=bool(case and case.status == Cancellation.Status.PENDING))


def customer_summary(telegram_id, order_id):
    order = _order_for_customer(telegram_id, order_id)
    return summary(order, destination=PaymentDestination.objects.filter(pk=1).first())


def _check_receivable(result):
    from tooba.cancellations.policy import check_progress

    check_progress(result.order)
    if not result.destination:
        raise ShopError("کارت مقصد هنوز در فروشگاه تنظیم نشده است.")
    if not result.next_row:
        raise ShopError("ماندهٔ قابل پرداختی برای این سفارش وجود ندارد.")
    if result.pending:
        raise ShopError("یک رسید برای این سفارش در انتظار بررسی است.")
    return result.next_row


@transaction.atomic
def begin_receipt(telegram_id, order_id):
    cart, _ = Cart.objects.select_for_update().get_or_create(telegram_id=telegram_id)
    result = customer_summary(telegram_id, order_id)
    row = _check_receivable(result)
    cart.step = RECEIPT_STEP
    cart.draft = {"order_id": str(order_id), "installment_id": row.installment.pk, "expected": row.remaining}
    cart.quote = {}
    cart.save(update_fields=["step", "draft", "quote"])
    return result


def receipt_target(telegram_id):
    return Cart.objects.filter(telegram_id=telegram_id, step=RECEIPT_STEP).values_list("draft", flat=True).first()


def inspect_image(content):
    if not 0 < len(content) <= MAX_RECEIPT_BYTES:
        raise ShopError("حجم عکس رسید باید حداکثر ۵ مگابایت باشد.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content), formats=("JPEG", "PNG", "WEBP")) as image:
                if image.width * image.height > MAX_RECEIPT_PIXELS:
                    raise ShopError("ابعاد عکس رسید از حد قابل قبول بیشتر است.")
                image.verify()
                return {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}[image.format]
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError,
            Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        if isinstance(error, ShopError):
            raise
        raise ShopError("عکس رسید معتبر نیست. از JPEG، PNG یا WebP استفاده کنید.") from error


@transaction.atomic
def save_receipt(telegram_id, target, message_id, file_key, content):
    order = lock_order(Order.objects.filter(telegram_id=telegram_id, pk=target["order_id"]))
    if not order:
        raise ShopError("این سفارش پیدا نشد.")
    source = f"telegram:{telegram_id}:{message_id}"
    if Receipt.objects.filter(source_message=source).exists():
        return False
    cart = Cart.objects.select_for_update().filter(telegram_id=telegram_id, step=RECEIPT_STEP).first()
    if not cart or target != cart.draft:
        raise ShopError("درخواست رسید عوض شده است. از صفحهٔ پرداخت دوباره شروع کنید.")
    result = summary(order, destination=PaymentDestination.objects.filter(pk=1).first())
    row = _check_receivable(result)
    if row.installment.pk != target["installment_id"] or row.remaining != target["expected"]:
        raise ShopError("مبلغ قابل پرداخت عوض شده است. صفحهٔ پرداخت را دوباره باز کنید.")
    added = _store_receipt(row, source, file_key, content)
    if not added:
        return False
    cart.step = ""
    cart.draft = {}
    cart.save(update_fields=["step", "draft"])
    return True


def _store_receipt(row, source, file_key, content, actor=None):
    mime = inspect_image(content)
    try:
        with transaction.atomic():
            Receipt.objects.create(
                installment=row.installment, expected_amount=row.remaining, source_message=source,
                telegram_file_key=file_key, image=content, image_type=mime,
                submitted_by=actor,
                digest=hashlib.sha256(content).hexdigest(),
            )
    except IntegrityError:
        if Receipt.objects.filter(source_message=source).exists():
            return False
        raise ShopError("این عکس قبلاً برای بررسی یا تأیید ثبت شده است.")
    return True


@transaction.atomic
def upload_manual_receipt(order_id, actor, content):
    _staff(actor)
    order = lock_order(Order.objects.filter(pk=order_id, channel__in=(Order.Channel.PHONE, Order.Channel.IN_PERSON)))
    if not order:
        raise ShopError("این فرم فقط برای سفارش تلفنی یا حضوری است.")
    row = _check_receivable(summary(order, destination=PaymentDestination.objects.filter(pk=1).first()))
    key = f"panel:{uuid.uuid4().hex}"
    return _store_receipt(row, key, key, content, actor=actor)


def customer_receipt(telegram_id, receipt_id):
    receipt = Receipt.objects.filter(pk=receipt_id, installment__order__telegram_id=telegram_id).first()
    if not receipt:
        raise ShopError("این رسید پیدا نشد.")
    return bytes(receipt.image), receipt.image_type


def _refresh_order(order):
    credits = _confirmed_credits(order)
    paid = sum(credit.amount for credit in credits)
    status = Order.Status.AWAITING_PAYMENT
    if paid >= order.total:
        status = Order.Status.PAID
    elif paid:
        status = Order.Status.PARTIALLY_PAID
    order.status = status
    order.save(update_fields=["status"])
    if order.payment_method == PaymentMethod.INSTALLMENTS:
        installments = list(order.installments.all())
        first_due = None
        accumulated = 0
        for credit in credits:
            accumulated += credit.amount
            if accumulated >= installments[0].amount:
                first_due = timezone.localdate(credit.created)
                break
        for installment in installments[1:]:
            installment.due_on = next_jalali_month(first_due, installment.number - 1) if first_due else None
        Installment.objects.bulk_update(installments[1:], ["due_on"])
    return paid


def _staff(actor, owner=False):
    if not (actor.is_active and actor.is_staff and (actor.is_superuser or not owner)):
        raise ShopError("برای این اقدام دسترسی ندارید.")


def _locked_receipt(receipt_id):
    from tooba.cancellations.policy import check_review

    order_ids = Installment.objects.filter(receipts__pk=receipt_id).values("order_id")
    order = lock_order(Order.objects.filter(pk__in=order_ids))
    if not order:
        raise ShopError("رسید پیدا نشد.")
    check_review(order)
    # The order lock serializes reviews and uploads for all installments of this order.
    return order, Receipt.objects.defer("image").get(pk=receipt_id)


@transaction.atomic
def review(receipt_id, actor, decision, note="", actual=None):
    _staff(actor)
    note = note.strip()
    if len(note) > 500:
        raise ShopError("توضیح بررسی باید حداکثر ۵۰۰ نویسه باشد.")
    if decision not in ("approve", "reject", "adjust"):
        raise ShopError("نوع تصمیم معتبر نیست.")
    if decision == "adjust":
        _staff(actor, owner=True)
    order, receipt = _locked_receipt(receipt_id)
    if receipt.status != Receipt.Status.PENDING:
        return False
    if decision == "reject":
        if not note:
            raise ShopError("برای رد رسید، دلیل را وارد کنید.")
        receipt.status = Receipt.Status.REJECTED
        notification = f"رسید نوبت {receipt.installment.number} رد شد. دلیل: {note}\nاز بخش پرداخت سفارش دوباره رسید بفرستید."
    else:
        row = summary(order).next_row
        if not row or row.installment.pk != receipt.installment_id:
            raise ShopError("این نوبت دیگر نوبت فعال سفارش نیست. رسید را بررسی و در صورت نیاز رد کنید.")
        if decision == "approve":
            if actual is not None and actual != row.remaining:
                raise ShopError("برای تأیید مبلغ متفاوت، گزینهٔ مخصوص آن را انتخاب کنید.")
            if receipt.expected_amount != row.remaining:
                raise ShopError("مانده از زمان دریافت رسید تغییر کرده است. اصلاح مبلغ فقط با مالک انجام می‌شود.")
            amount = row.remaining
        else:
            if type(actual) is not int or not 1 <= actual <= MAX_CREDIT or not note:
                raise ShopError("برای ثبت مبلغ متفاوت، مبلغ مثبت و دلیل بررسی را وارد کنید.")
            amount = actual
        LedgerEntry.objects.create(receipt=receipt, kind=LedgerEntry.Kind.CREDIT, amount=amount, actor=actor, note=note)
        receipt.status = Receipt.Status.APPROVED
        notification = f"رسید نوبت {receipt.installment.number} با مبلغ {amount:,} تومان تأیید شد."
    receipt.reviewed_at = timezone.now()
    receipt.reviewed_by = actor
    receipt.review_note = note
    receipt.save(update_fields=["status", "reviewed_at", "reviewed_by", "review_note"])
    if receipt.status == Receipt.Status.APPROVED:
        paid = _refresh_order(order)
        notification += f"\nماندهٔ پرداخت: {max(0, order.total - paid):,} تومان."
    PaymentNotice.enqueue(order, notification)
    return True


@transaction.atomic
def reverse_approval(receipt_id, actor, note):
    _staff(actor, owner=True)
    note = note.strip()
    if not note or len(note) > 500:
        raise ShopError("برای اصلاح تأیید، دلیل را وارد کنید.")
    order, receipt = _locked_receipt(receipt_id)
    if receipt.status != Receipt.Status.APPROVED:
        return False
    credit = receipt.entries.get(kind=LedgerEntry.Kind.CREDIT)
    LedgerEntry.objects.create(
        receipt=receipt, kind=LedgerEntry.Kind.REVERSAL, amount=credit.amount, actor=actor, note=note,
    )
    receipt.status = Receipt.Status.REVERSED
    receipt.save(update_fields=["status"])
    paid = _refresh_order(order)
    PaymentNotice.enqueue(order, f"تأیید رسید اصلاح شد. دلیل: {note}\nماندهٔ پرداخت: {max(0, order.total - paid):,} تومان.")
    return True
