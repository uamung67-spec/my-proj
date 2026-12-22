import uuid
from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from tooba.catalog.models import MAX_PRICE, Variant

FREE_SHIPPING_MINIMUM = 20_000_000
MAX_QUANTITY = 999
MAX_CART_LINES = 12


class PaymentMethod(models.TextChoices):
    FULL = "full", "پرداخت کامل"
    TWO_PARTS = "two_parts", "پرداخت دو مرحله‌ای"
    INSTALLMENTS = "installments", "اقساط طوبی وود"


class Delivery(models.TextChoices):
    TOGETHER = "together", "ارسال یکجا"
    SEPARATE = "separate", "ارسال جدا"


class SalesSettings(models.Model):
    shipping_tariff = models.PositiveBigIntegerField(
        "تعرفهٔ هر مرسوله (تومان)", validators=[MaxValueValidator(MAX_PRICE)],
    )
    installment_rate = models.DecimalField(
        "درصد کارمزد اقساط", max_digits=7, decimal_places=2,
        validators=[MinValueValidator(Decimal("0")), MaxValueValidator(Decimal("10000"))],
    )

    class Meta:
        verbose_name = "تنظیمات صورتحساب"
        verbose_name_plural = "تنظیمات صورتحساب"
        constraints = [
            models.CheckConstraint(condition=models.Q(pk=1), name="shop_single_sales_settings"),
            models.CheckConstraint(condition=models.Q(shipping_tariff__lte=MAX_PRICE), name="shop_tariff_range"),
            models.CheckConstraint(
                condition=models.Q(installment_rate__gte=0, installment_rate__lte=10000),
                name="shop_installment_rate_range",
            ),
        ]

    def __str__(self):
        return "تعرفهٔ ارسال و کارمزد اقساط"


class Cart(models.Model):
    telegram_id = models.PositiveBigIntegerField(unique=True)
    step = models.CharField(max_length=20, blank=True)
    search_term = models.CharField(max_length=120, blank=True)
    draft = models.JSONField(default=dict, blank=True)
    quote = models.JSONField(default=dict, blank=True)


class CartLine(models.Model):
    cart = models.ForeignKey(Cart, models.CASCADE, related_name="lines")
    variant = models.ForeignKey(Variant, models.PROTECT)
    quantity = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["cart", "variant"], name="shop_cart_unique_variant"),
            models.CheckConstraint(condition=models.Q(quantity__gte=1, quantity__lte=MAX_QUANTITY),
                                   name="shop_cart_quantity_range"),
        ]


class Order(models.Model):
    class Channel(models.TextChoices):
        TELEGRAM = "telegram", "تلگرام"
        PHONE = "phone", "تلفنی"
        IN_PERSON = "in_person", "حضوری"

    class Status(models.TextChoices):
        AWAITING_PAYMENT = "awaiting_payment", "در انتظار پرداخت"
        PARTIALLY_PAID = "partially_paid", "در انتظار تکمیل پرداخت"
        PAID = "paid", "تسویه‌شده"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    telegram_id = models.PositiveBigIntegerField(null=True, db_index=True, verbose_name="شناسه تلگرام")
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT, null=True, verbose_name="ثبت‌کننده")
    channel = models.CharField(max_length=12, choices=Channel, verbose_name="کانال")
    status = models.CharField(max_length=20, choices=Status, default=Status.AWAITING_PAYMENT, verbose_name="وضعیت")
    created = models.DateTimeField(auto_now_add=True, verbose_name="زمان ثبت")
    customer_name = models.CharField(max_length=100, verbose_name="نام مشتری")
    phone = models.CharField(max_length=11, verbose_name="شماره تلفن")
    province = models.CharField(max_length=60, verbose_name="استان")
    city = models.CharField(max_length=60, verbose_name="شهر")
    address = models.CharField(max_length=400, verbose_name="نشانی")
    postcode = models.CharField(max_length=10, blank=True, verbose_name="کدپستی")
    payment_method = models.CharField(max_length=16, choices=PaymentMethod, verbose_name="روش پرداخت")
    delivery = models.CharField(max_length=10, choices=Delivery, verbose_name="روش ارسال")
    shipment_count = models.PositiveSmallIntegerField(verbose_name="تعداد مرسوله")
    free_shipments = models.PositiveSmallIntegerField(verbose_name="مرسوله رایگان")
    shipping_tariff = models.PositiveBigIntegerField(verbose_name="تعرفهٔ هر مرسوله")
    shipping_cost = models.PositiveBigIntegerField(verbose_name="هزینهٔ ارسال")
    items_total = models.PositiveBigIntegerField(verbose_name="جمع محصولات")
    installment_rate = models.DecimalField(max_digits=7, decimal_places=2, verbose_name="درصد کارمزد")
    installment_fee = models.PositiveBigIntegerField(verbose_name="مبلغ کارمزد")
    total = models.PositiveBigIntegerField(verbose_name="مبلغ نهایی")

    class Meta:
        ordering = ["-created", "-pk"]
        verbose_name = "سفارش"
        verbose_name_plural = "سفارش‌ها"

    @property
    def reference(self):
        return f"TW-{self.pk.hex.upper()}"

    def __str__(self):
        return self.reference


class OrderLine(models.Model):
    class Shipment(models.TextChoices):
        TOGETHER = "together", "یکجا"
        AVAILABLE = "available", "اقلام موجود"
        MADE = "made", "اقلام تولیدی"

    order = models.ForeignKey(Order, models.CASCADE, related_name="lines")
    variant = models.ForeignKey(Variant, models.PROTECT)
    product_code = models.CharField(max_length=50, verbose_name="کد محصول")
    variant_code = models.CharField(max_length=50, verbose_name="کد تنوع")
    name = models.CharField(max_length=160, verbose_name="نام محصول")
    title = models.CharField(max_length=160, blank=True, verbose_name="تنوع")
    status_at_order = models.CharField(max_length=16, choices=Variant.Status, verbose_name="وضعیت موقع خرید")
    shipment = models.CharField(max_length=10, choices=Shipment, verbose_name="مرسوله")
    quantity = models.PositiveSmallIntegerField(verbose_name="تعداد")
    unit_price = models.PositiveBigIntegerField(verbose_name="قیمت واحد")

    class Meta:
        ordering = ["pk"]
        verbose_name = "ردیف سفارش"
        verbose_name_plural = "اقلام سفارش"

    @property
    def subtotal(self):
        return self.unit_price * self.quantity


class ManualOrderPreview(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, models.CASCADE)
    created = models.DateTimeField(auto_now_add=True)
    draft = models.JSONField()
    invoice = models.JSONField()
