from datetime import time

from django.db import transaction
from django.db.models import Case, CharField, Exists, OuterRef, Value, When
from django.utils import timezone

from tooba.cancellations.policy import allowed_queue, current
from tooba.payments.models import Installment, PaymentNotice
from tooba.payments.service import jalali_display, summary
from tooba.shop.models import Order, PaymentMethod
from tooba.shop.locks import lock_order

from .models import InstallmentReminder, ReminderSchedule

DEFAULT_HOUR = time(10)


@transaction.atomic
def _schedule_order(order_id, today):
    order = lock_order(Order.objects.filter(pk=order_id))
    if not order or order.status == Order.Status.PAID or current(order):
        return 0
    scheduled = 0
    for row in summary(order).rows:
        installment = row.installment
        due = installment.due_on
        if not row.remaining or not due or due > today:
            continue
        kind = InstallmentReminder.Kind.DUE if due == today else InstallmentReminder.Kind.OVERDUE
        reminder, created = InstallmentReminder.objects.get_or_create(
            installment=installment, due_on=due, kind=kind,
        )
        if not created:
            continue
        label = "یادآوری سررسید" if kind == InstallmentReminder.Kind.DUE else "یادآوری دیرکرد"
        reminder.notice = PaymentNotice.enqueue(
            order, f"{label} نوبت {installment.number} ({jalali_display(due)}). "
                   "ماندهٔ به‌روز این نوبت را در «پرداخت‌ها و ارسال رسید» ببینید.",
        )
        if reminder.notice:
            reminder.save(update_fields=["notice"])
        scheduled += 1
    return scheduled


def schedule_reminders(now=None):
    local = timezone.localtime(now or timezone.now())
    schedule = ReminderSchedule.objects.filter(pk=1).first()
    if local.time() < (schedule.send_at if schedule else DEFAULT_HOUR):
        return 0
    today = local.date()
    existing = InstallmentReminder.objects.filter(
        installment_id=OuterRef("pk"), due_on=OuterRef("due_on"), kind=OuterRef("reminder_kind"),
    )
    orders = Installment.objects.filter(
        order__payment_method=PaymentMethod.INSTALLMENTS, due_on__lte=today, amount__gt=0,
    ).filter(allowed_queue()).exclude(order__status=Order.Status.PAID).alias(
        reminder_kind=Case(
            When(due_on=today, then=Value(InstallmentReminder.Kind.DUE)),
            default=Value(InstallmentReminder.Kind.OVERDUE), output_field=CharField(),
        ),
    ).filter(~Exists(existing)).order_by().values_list("order_id", flat=True).distinct()
    return sum(_schedule_order(order_id, today) for order_id in list(orders))


def should_deliver(notice):
    reminder = InstallmentReminder.objects.filter(notice=notice).select_related("installment").first()
    if not reminder:
        return True
    if current(notice.order):
        return False
    if reminder.installment.due_on != reminder.due_on:
        return False
    if reminder.kind == InstallmentReminder.Kind.DUE and reminder.due_on < timezone.localdate():
        return False
    return any(
        row.installment.pk == reminder.installment_id and row.remaining > 0
        for row in summary(notice.order).rows
    )
