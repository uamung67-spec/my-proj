from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models
from django.db.models import Q

from tooba.shop.models import Order


class PaymentDestination(models.Model):
    card_number = models.CharField(
        "شماره کارت مقصد", max_length=16,
        validators=[RegexValidator(r"\A[0-9]{16}\Z", "شماره کارت باید ۱۶ رقم باشد.")],
    )
    account_name = models.CharField("نام صاحب حساب", max_length=120)

    class Meta:
        verbose_name = "کارت مقصد"
        verbose_name_plural = "کارت مقصد"
        constraints = [models.CheckConstraint(condition=Q(pk=1), name="payments_one_destination")]

    def __str__(self):
        return "کارت مقصد فروشگاه"


class Installment(models.Model):
    order = models.ForeignKey(Order, models.PROTECT, related_name="installments", verbose_name="سفارش")
    number = models.PositiveSmallIntegerField("نوبت")
    amount = models.PositiveBigIntegerField("مبلغ (تومان)")
    due_on = models.DateField("سررسید", null=True)

    class Meta:
        ordering = ["number"]
        verbose_name = "نوبت پرداخت"
        verbose_name_plural = "نوبت‌های پرداخت"
        constraints = [
            models.UniqueConstraint(fields=["order", "number"], name="payments_unique_installment"),
            models.CheckConstraint(condition=Q(number__gte=1, number__lte=3), name="payments_installment_number"),
        ]

    def __str__(self):
        return f"{self.order.reference} · نوبت {self.number}"


class Receipt(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "در انتظار بررسی"
        APPROVED = "approved", "تأییدشده"
        REJECTED = "rejected", "ردشده"
        REVERSED = "reversed", "تأیید اصلاح‌شده"

    installment = models.ForeignKey(Installment, models.PROTECT, related_name="receipts", verbose_name="نوبت پرداخت")
    created = models.DateTimeField("زمان ارسال", auto_now_add=True)
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, models.PROTECT, null=True, related_name="+", verbose_name="ثبت‌کنندهٔ پنل",
    )
    source_message = models.CharField(max_length=80, unique=True, editable=False)
    telegram_file_key = models.CharField(max_length=160, editable=False)
    digest = models.CharField(max_length=64, editable=False)
    image = models.BinaryField(editable=False)
    image_type = models.CharField(max_length=20, editable=False)
    expected_amount = models.PositiveBigIntegerField("مبلغ مورد انتظار")
    status = models.CharField("وضعیت", max_length=10, choices=Status, default=Status.PENDING)
    reviewed_at = models.DateTimeField("زمان بررسی", null=True)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT, null=True, verbose_name="بررسی‌کننده")
    review_note = models.CharField("توضیح بررسی", max_length=500, blank=True)

    class Meta:
        ordering = ["-created", "-pk"]
        verbose_name = "رسید"
        verbose_name_plural = "رسیدها"
        constraints = [
            models.UniqueConstraint(fields=["installment"], condition=Q(status="pending"), name="payments_one_pending"),
            models.UniqueConstraint(
                fields=["digest"], condition=Q(status__in=["pending", "approved"]), name="payments_active_image_once",
            ),
            models.UniqueConstraint(
                fields=["telegram_file_key"], condition=Q(status__in=["pending", "approved"]),
                name="payments_active_telegram_file_once",
            ),
        ]

    def __str__(self):
        return f"رسید {self.pk}"


class LedgerEntry(models.Model):
    class Kind(models.TextChoices):
        CREDIT = "credit", "تأیید دریافت"
        REVERSAL = "reversal", "اصلاح دریافت"

    receipt = models.ForeignKey(Receipt, models.PROTECT, related_name="entries", verbose_name="رسید")
    kind = models.CharField("عملیات", max_length=8, choices=Kind)
    amount = models.PositiveBigIntegerField("مبلغ")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT, verbose_name="ثبت‌کننده")
    note = models.CharField("توضیح", max_length=500, blank=True)
    created = models.DateTimeField("زمان", auto_now_add=True)

    class Meta:
        ordering = ["created", "pk"]
        verbose_name = "سطر دفتر پرداخت"
        verbose_name_plural = "دفتر پرداخت"
        constraints = [
            models.UniqueConstraint(fields=["receipt", "kind"], name="payments_ledger_entry_once"),
            models.CheckConstraint(condition=Q(amount__gt=0), name="payments_ledger_positive_amount"),
        ]


class PaymentNotice(models.Model):
    order = models.ForeignKey(Order, models.PROTECT)
    text = models.TextField()
    available_at = models.DateTimeField(db_index=True)
    sent_at = models.DateTimeField(null=True)
    stopped_at = models.DateTimeField(null=True)
    attempts = models.PositiveIntegerField(default=0)

    @classmethod
    def enqueue(cls, order, text):
        if order.telegram_id is None:
            return None
        from django.utils import timezone

        return cls.objects.create(
            order=order, text=f"سفارش {order.reference}\n{text}", available_at=timezone.now(),
        )
