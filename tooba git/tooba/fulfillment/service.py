from datetime import timedelta

from django.db import transaction
from django.db.models import F, OuterRef, Q, Subquery, Sum
from django.utils import timezone

from tooba.catalog.models import Variant
from tooba.cancellations import policy as cancellation_policy
from tooba.payments.models import Installment, LedgerEntry, PaymentNotice, Receipt
from tooba.payments.service import jalali_display, summary
from tooba.shop.checkout import ShopError
from tooba.shop.models import Order, OrderLine, PaymentMethod
from tooba.shop.locks import lock_order

from .models import FulfillmentEvent, Production, Shipment

PRODUCTION_DAYS = 20


def initialize(order):
    lines = list(order.lines.values_list("shipment", "status_at_order"))
    if any(status == Variant.Status.MAKE_TO_ORDER for _, status in lines):
        Production.objects.create(order=order)
    Shipment.objects.bulk_create([Shipment(order=order, group=group) for group in sorted({group for group, _ in lines})])


def _locked_order(order_id, actor):
    if not (actor.is_active and actor.is_staff):
        raise ShopError("برای این اقدام دسترسی ندارید.")
    order = lock_order(Order.objects.filter(pk=order_id))
    if not order:
        raise ShopError("سفارش پیدا نشد.")
    cancellation_policy.check_progress(order)
    return order


def _start_allowed(order):
    result = summary(order)
    if order.payment_method == PaymentMethod.TWO_PARTS:
        first = result.rows[0]
        return result.paid > 0 and first.remaining == 0
    return result.remaining == 0


def requires_production(shipment):
    return shipment.group in (OrderLine.Shipment.TOGETHER, OrderLine.Shipment.MADE)


def _shipment_blocked(order, shipment):
    if summary(order).remaining:
        return "سفارش هنوز تسویه نشده است."
    production = getattr(order, "production", None)
    if requires_production(shipment) and production and production.status != Production.Status.FINISHED:
        return "کالای تولیدی این مرسوله هنوز آماده نشده است."
    return ""


def _record(order, actor, action, text, *, shipment=None, old_date=None, new_date=None, note=""):
    event = FulfillmentEvent.objects.create(
        order=order, actor=actor, action=action, customer_text=text, shipment=shipment,
        old_date=old_date, new_date=new_date, note=note,
    )
    PaymentNotice.enqueue(order, text)
    return event


@transaction.atomic
def advance_production(order_id, actor, action):
    order = _locked_order(order_id, actor)
    production = Production.objects.filter(order=order).first()
    if not production:
        raise ShopError("این سفارش بخش تولید ندارد.")
    now = timezone.now()
    if action == "start" and production.status == Production.Status.WAITING:
        if not _start_allowed(order):
            raise ShopError("شرط پرداخت برای شروع تولید فراهم نیست.")
        production.started_at = now
        production.estimated_ready_on = timezone.localdate(now) + timedelta(days=PRODUCTION_DAYS)
        production.status = Production.Status.STARTED
        production.save(update_fields=["started_at", "estimated_ready_on", "status"])
        text = f"تولید سفارش آغاز شد. موعد پیش‌بینی آماده‌شدن: {jalali_display(production.estimated_ready_on)}."
        _record(order, actor, FulfillmentEvent.Action.START, text, new_date=production.estimated_ready_on)
    elif action == "finish" and production.status == Production.Status.STARTED:
        production.finished_at = now
        production.status = Production.Status.FINISHED
        production.save(update_fields=["finished_at", "status"])
        _record(order, actor, FulfillmentEvent.Action.FINISH, "تولید اقلام سفارشی کامل شد.")
    else:
        raise ShopError("این تغییر با وضعیت فعلی تولید سازگار نیست.")


def _shipment_for(order, pk):
    shipment = Shipment.objects.filter(order=order, pk=pk).first()
    if not shipment:
        raise ShopError("مرسوله در این سفارش پیدا نشد.")
    return shipment


@transaction.atomic
def advance_shipment(order_id, actor, shipment_id, action, tracking_code=""):
    order = _locked_order(order_id, actor)
    shipment = _shipment_for(order, shipment_id)
    now = timezone.now()
    tracking_code = tracking_code.strip()
    if len(tracking_code) > 100:
        raise ShopError("کد رهگیری باید حداکثر ۱۰۰ نویسه باشد.")
    next_steps = {
        "ready": (Shipment.Status.WAITING, Shipment.Status.READY, "ready_at"),
        "send": (Shipment.Status.READY, Shipment.Status.SENT, "sent_at"),
        "deliver": (Shipment.Status.SENT, Shipment.Status.DELIVERED, "delivered_at"),
    }
    if action not in next_steps or next_steps[action][0] != shipment.status:
        raise ShopError("این تغییر با وضعیت فعلی مرسوله سازگار نیست.")
    if action in ("ready", "send"):
        blocked = _shipment_blocked(order, shipment)
        if blocked:
            raise ShopError(blocked)
    _, shipment.status, dated_field = next_steps[action]
    setattr(shipment, dated_field, now)
    fields = ["status", dated_field]
    if action == "send":
        shipment.tracking_code = tracking_code
        fields.append("tracking_code")
    shipment.save(update_fields=fields)
    text = f"مرسولهٔ «{shipment.get_group_display()}» {shipment.get_status_display()}."
    if tracking_code and action == "send":
        text += f" کد رهگیری: {tracking_code}"
    if action == "deliver" and not order.shipments.exclude(status=Shipment.Status.DELIVERED).exists():
        text += "\nهمهٔ مرسوله‌ها تحویل شدند و سفارش تکمیل شد."
    _record(order, actor, action, text, shipment=shipment)


@transaction.atomic
def update_customer(order_id, actor, kind, note, date=None, shipment_id=None):
    order = _locked_order(order_id, actor)
    note = note.strip()
    if not 1 <= len(note) <= 500:
        raise ShopError("متن یا دلیل تغییر را حداکثر در ۵۰۰ نویسه وارد کنید.")
    shipment = None
    old_date = None
    if kind == FulfillmentEvent.Action.PRODUCTION_DATE:
        target = Production.objects.filter(order=order, status=Production.Status.STARTED).first()
        if not target:
            raise ShopError("موعد آماده‌شدن فقط در زمان تولید تنظیم می‌شود.")
        field = "estimated_ready_on"
        label = "آماده‌شدن تولید"
    elif kind == FulfillmentEvent.Action.DELIVERY_DATE:
        shipment = target = _shipment_for(order, shipment_id)
        if shipment.status == Shipment.Status.DELIVERED:
            raise ShopError("این مرسوله تحویل شده است.")
        field = "estimated_delivery_on"
        label = f"تحویل مرسولهٔ «{shipment.get_group_display()}»"
    elif kind == FulfillmentEvent.Action.NOTE:
        last = order.fulfillment_events.first()
        if last and last.action == kind and last.note == note:
            return False
        _record(order, actor, kind, note, note=note)
        return True
    else:
        raise ShopError("نوع تغییر معتبر نیست.")
    old_date = getattr(target, field)
    if not date or date < timezone.localdate() or date == old_date:
        raise ShopError("موعد متفاوتی در امروز یا آینده انتخاب کنید.")
    setattr(target, field, date)
    target.save(update_fields=[field])
    previous = f" (موعد قبلی {jalali_display(old_date)})" if old_date else ""
    _record(order, actor, kind, f"موعد پیش‌بینی‌شدهٔ {label}: {jalali_display(date)}{previous}.\nدلیل: {note}",
            shipment=shipment, old_date=old_date, new_date=date, note=note)
    return True


def production_queue():
    amount_due = Installment.objects.filter(order_id=OuterRef("order_id"), number=1).values("amount")
    credited = LedgerEntry.objects.filter(
        receipt__installment__order_id=OuterRef("order_id"), receipt__status=Receipt.Status.APPROVED,
        kind=LedgerEntry.Kind.CREDIT,
    ).order_by().values("receipt__installment__order_id").annotate(total=Sum("amount")).values("total")
    eligible = Q(order__status=Order.Status.PAID) | Q(
        order__payment_method=PaymentMethod.TWO_PARTS, first_paid__gte=F("first_due"),
    )
    return Production.objects.select_related("order").annotate(
        first_due=Subquery(amount_due), first_paid=Subquery(credited),
    ).filter(eligible | ~Q(status=Production.Status.WAITING)).filter(
        cancellation_policy.allowed_queue(),
    ).order_by("order__created", "pk")


def shipment_queue():
    eligible = Q(group=OrderLine.Shipment.AVAILABLE) | Q(order__production__isnull=True) | Q(
        order__production__status=Production.Status.FINISHED,
    )
    return Shipment.objects.filter(
        (eligible & Q(order__status=Order.Status.PAID)) | Q(status__in=[Shipment.Status.SENT, Shipment.Status.DELIVERED]),
    ).filter(cancellation_policy.allowed_queue()).select_related("order").order_by("order__created", "pk")


def fulfillment_details(order):
    shipments = list(order.shipments.all())
    production = getattr(order, "production", None)
    if shipments and all(item.status == Shipment.Status.DELIVERED for item in shipments):
        overall = "تکمیل‌شده"
    elif shipments and all(item.status in (Shipment.Status.SENT, Shipment.Status.DELIVERED) for item in shipments):
        overall = "ارسال‌شده"
    elif any(item.status in (Shipment.Status.SENT, Shipment.Status.DELIVERED) for item in shipments):
        overall = "ارسال بخشی"
    else:
        overall = ""
    return production, shipments, overall


def customer_tracking(telegram_id, order_id):
    order = Order.objects.filter(telegram_id=telegram_id, pk=order_id).first()
    if not order:
        raise ShopError("سفارشی با این شناسه یافت نشد.")
    production, shipments, overall = fulfillment_details(order)
    text = [f"پیگیری سفارش {order.reference}", f"پرداخت: {order.get_status_display()}"]
    case = cancellation_policy.current(order)
    if case:
        return f"پیگیری سفارش {order.reference}\n{case.get_status_display()}"
    if overall:
        text.append(f"وضعیت: {overall}")
    if production:
        text.append(f"تولید: {production.get_status_display()}")
        if production.estimated_ready_on:
            text.append(f"موعد آماده‌شدن: {jalali_display(production.estimated_ready_on)}")
    for shipment in shipments:
        text.append(f"مرسولهٔ «{shipment.get_group_display()}»: {shipment.get_status_display()}")
        if shipment.estimated_delivery_on:
            text.append(f"موعد تقریبی تحویل: {jalali_display(shipment.estimated_delivery_on)}")
        if shipment.tracking_code:
            text.append(f"کد رهگیری: {shipment.tracking_code}")
    updates = list(order.fulfillment_events.filter(action__in=[
        FulfillmentEvent.Action.NOTE, FulfillmentEvent.Action.PRODUCTION_DATE, FulfillmentEvent.Action.DELIVERY_DATE,
    ]).values_list("customer_text", flat=True)[:3])
    if updates:
        text.append("\nپیام‌های اخیر فروشگاه:")
        text.extend(updates)
    return "\n".join(text)
