from datetime import time

from django.conf import settings
from django.db import models

from tooba.payments.models import Installment, PaymentNotice
from tooba.shop.models import Order, OrderLine


class Production(models.Model):
    class Status(models.TextChoices):
        WAITING = "waiting", "در انتظار تولید"
        STARTED = "started", "در حال تولید"
        FINISHED = "finished", "تولید تکمیل شده"

    order = models.OneToOneField(Order, models.PROTECT, related_name="production")
    status = models.CharField(max_length=10, choices=Status, default=Status.WAITING)
    started_at = models.DateTimeField(null=True)
    estimated_ready_on = models.DateField(null=True)
    finished_at = models.DateTimeField(null=True)


class Shipment(models.Model):
    class Status(models.TextChoices):
        WAITING = "waiting", "در انتظار ارسال"
        READY = "ready", "آماده ارسال"
        SENT = "sent", "ارسال‌شده"
        DELIVERED = "delivered", "تحویل‌شده"

    order = models.ForeignKey(Order, models.PROTECT, related_name="shipments")
    group = models.CharField(max_length=10, choices=OrderLine.Shipment)
    status = models.CharField(max_length=10, choices=Status, default=Status.WAITING)
    estimated_delivery_on = models.DateField(null=True)
    ready_at = models.DateTimeField(null=True)
    sent_at = models.DateTimeField(null=True)
    delivered_at = models.DateTimeField(null=True)
    tracking_code = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ["group", "pk"]
        constraints = [
            models.UniqueConstraint(fields=["order", "group"], name="unique_fulfillment_shipment_group"),
        ]


class FulfillmentEvent(models.Model):
    class Action(models.TextChoices):
        START = "start", "شروع تولید"
        FINISH = "finish", "پایان تولید"
        READY = "ready", "آماده‌سازی مرسوله"
        SEND = "send", "ثبت ارسال"
        DELIVER = "deliver", "ثبت تحویل"
        PRODUCTION_DATE = "production_date", "تغییر موعد تولید"
        DELIVERY_DATE = "delivery_date", "تغییر موعد تحویل"
        NOTE = "note", "پیام برای مشتری"

    order = models.ForeignKey(Order, models.PROTECT, related_name="fulfillment_events")
    shipment = models.ForeignKey(Shipment, models.PROTECT, null=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT)
    action = models.CharField(max_length=20, choices=Action)
    created = models.DateTimeField(auto_now_add=True)
    old_date = models.DateField(null=True)
    new_date = models.DateField(null=True)
    note = models.CharField(max_length=500, blank=True)
    customer_text = models.TextField()

    class Meta:
        ordering = ["-created", "-pk"]


class ReminderSchedule(models.Model):
    send_at = models.TimeField("ساعت یادآوری به وقت تهران", default=time(10))

    class Meta:
        verbose_name = "ساعت یادآوری"
        verbose_name_plural = "ساعت یادآوری"
        constraints = [models.CheckConstraint(condition=models.Q(pk=1), name="one_reminder_schedule")]

    def __str__(self):
        return "زمان‌بندی یادآوری اقساط"


class InstallmentReminder(models.Model):
    class Kind(models.TextChoices):
        DUE = "due", "سررسید"
        OVERDUE = "overdue", "دیرکرد"

    installment = models.ForeignKey(Installment, models.PROTECT)
    due_on = models.DateField()
    kind = models.CharField(max_length=8, choices=Kind)
    created = models.DateTimeField(auto_now_add=True)
    notice = models.OneToOneField(PaymentNotice, models.PROTECT, null=True)
    acknowledged_at = models.DateTimeField(null=True)
    acknowledged_by = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT, null=True)

    class Meta:
        ordering = ["-created", "-pk"]
        constraints = [
            models.UniqueConstraint(fields=["installment", "due_on", "kind"], name="one_installment_reminder_per_due_date"),
        ]
