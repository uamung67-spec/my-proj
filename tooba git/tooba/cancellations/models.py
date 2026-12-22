import uuid

from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models
from django.db.models import Q

from tooba.shop.models import Order


class CancellationQuote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, models.CASCADE)
    created = models.DateTimeField(auto_now_add=True, db_index=True)
    basis = models.JSONField()


class Cancellation(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "در انتظار بررسی لغو"
        REJECTED = "rejected", "رد درخواست لغو"
        REFUND_PENDING = "refund_pending", "لغوشده · در انتظار استرداد"
        COMPLETED = "completed", "لغوشده · رسیدگی تکمیل شد"

    id = models.UUIDField(primary_key=True, editable=False)
    order = models.ForeignKey(Order, models.PROTECT, related_name="cancellations")
    status = models.CharField(max_length=16, choices=Status, default=Status.PENDING)
    requested_at = models.DateTimeField(auto_now_add=True)
    requested_basis = models.JSONField()
    final_basis = models.JSONField(default=dict, blank=True)
    reviewed_at = models.DateTimeField(null=True)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT, null=True)
    review_note = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ["-requested_at", "-pk"]
        constraints = [
            models.UniqueConstraint(fields=["order"], condition=~Q(status="rejected"), name="one_live_cancellation_per_order"),
        ]


class Refund(models.Model):
    cancellation = models.OneToOneField(Cancellation, models.PROTECT, related_name="refund")
    amount = models.PositiveBigIntegerField()
    reference = models.CharField(max_length=100, unique=True)
    image = models.BinaryField(editable=False)
    image_type = models.CharField(max_length=20, editable=False)
    digest = models.CharField(max_length=64, unique=True, editable=False)
    recorded_at = models.DateTimeField(auto_now_add=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT)

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(amount__gt=0), name="positive_refund")]


class SupportContact(models.Model):
    username = models.CharField(
        "نام کاربری تلگرام پشتیبانی", max_length=32,
        validators=[RegexValidator(r"\A[A-Za-z][A-Za-z0-9_]{4,31}\Z", "نام کاربری معتبر بدون @ وارد کنید.")],
    )

    class Meta:
        verbose_name = "حساب پشتیبانی"
        verbose_name_plural = "حساب پشتیبانی"
        constraints = [models.CheckConstraint(condition=Q(pk=1), name="one_support_contact")]

    def __str__(self):
        return f"@{self.username}"
