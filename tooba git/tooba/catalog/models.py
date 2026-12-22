import uuid

from django.conf import settings
from django.core.validators import RegexValidator, URLValidator
from django.db import models, transaction
from django.db.models import Q

validate_code = RegexValidator(r"\A[A-Z0-9][A-Z0-9-]{0,49}\Z", "کد باید شامل حروف بزرگ لاتین، عدد یا خط تیره باشد.")
validate_photo_url = URLValidator(schemes=["https"])
MAX_PRICE = 999_999_999_999


class Category(models.Model):
    name = models.CharField("نام", max_length=120, unique=True)

    class Meta:
        verbose_name = "دسته"
        verbose_name_plural = "دسته‌ها"
        ordering = ["name"]

    def __str__(self):
        return self.name


class ProductCodeSequence(models.Model):
    next_number = models.PositiveIntegerField(default=1)

    @classmethod
    def lock_for_write(cls):
        sequence, _ = cls.objects.select_for_update().get_or_create(pk=1)
        return sequence


class Product(models.Model):
    code = models.CharField("کد محصول", max_length=50, unique=True, validators=[validate_code])
    name = models.CharField("نام", max_length=160)
    category = models.ForeignKey(Category, models.PROTECT, verbose_name="دسته")
    description = models.TextField("توضیحات", blank=True, max_length=4000)
    care = models.TextField("نگهداری", blank=True, max_length=4000)
    is_active = models.BooleanField("نمایش در کاتالوگ", default=True)

    class Meta:
        verbose_name = "محصول"
        verbose_name_plural = "محصولات"
        ordering = ["code"]

    def __str__(self):
        return f"{self.code} · {self.name}"

    @transaction.atomic
    def assign_code(self):
        sequence = ProductCodeSequence.lock_for_write()
        while True:
            code = f"TW-{sequence.next_number:04d}"
            sequence.next_number += 1
            if not Product.objects.filter(code=code).exists():
                sequence.save(update_fields=["next_number"])
                self.code = code
                return


class VariantQuerySet(models.QuerySet):
    def orderable(self):
        return self.filter(product__is_active=True).exclude(status="inactive")


class Variant(models.Model):
    class Status(models.TextChoices):
        AVAILABLE = "available", "موجود"
        MAKE_TO_ORDER = "make_to_order", "قابل تولید"
        INACTIVE = "inactive", "غیرفعال"

    product = models.ForeignKey(Product, models.PROTECT, related_name="variants", verbose_name="محصول")
    code = models.CharField("کد تنوع", max_length=50, unique=True, validators=[validate_code])
    title = models.CharField("شرح تنوع", max_length=160, blank=True)
    dimensions = models.CharField("ابعاد", max_length=120, blank=True)
    material = models.CharField("جنس چوب", max_length=120, blank=True)
    usage = models.CharField("کاربرد", max_length=160, blank=True)
    style = models.CharField("سبک", max_length=160, blank=True)
    price = models.PositiveBigIntegerField("قیمت (تومان)")
    status = models.CharField("وضعیت", choices=Status, max_length=16)
    objects = VariantQuerySet.as_manager()

    class Meta:
        verbose_name = "تنوع"
        verbose_name_plural = "تنوع‌ها"
        ordering = ["code"]
        constraints = [
            models.CheckConstraint(condition=Q(price__gte=1, price__lte=MAX_PRICE), name="catalog_variant_price_range"),
            models.CheckConstraint(condition=Q(status__in=["available", "make_to_order", "inactive"]), name="catalog_variant_status"),
        ]

    def __str__(self):
        return self.code

    def assign_code(self):
        prefix = self.product.code[:40]
        number = 1
        while True:
            code = f"{prefix}-V{number:02d}"
            if not Variant.objects.filter(code=code).exists():
                self.code = code
                return
            number += 1


def photo_path(instance, filename):
    suffix = filename.rsplit(".", 1)[-1].lower()
    return f"catalog/{uuid.uuid4().hex}.{suffix}"


class Photo(models.Model):
    product = models.ForeignKey(Product, models.PROTECT, related_name="photos", verbose_name="محصول")
    position = models.PositiveSmallIntegerField("ترتیب")
    url = models.URLField("لینک HTTPS", max_length=1000, blank=True, validators=[validate_photo_url])
    file = models.ImageField("عکس", upload_to=photo_path, blank=True)

    class Meta:
        verbose_name = "عکس"
        verbose_name_plural = "عکس‌ها"
        ordering = ["position", "pk"]
        constraints = [
            models.UniqueConstraint(fields=["product", "position"], name="catalog_photo_position"),
            models.CheckConstraint(condition=Q(position__gte=1), name="catalog_photo_positive_position"),
            models.CheckConstraint(
                condition=(Q(url="") & ~Q(file="")) | (~Q(url="") & Q(file="")),
                name="catalog_photo_one_source",
            ),
        ]


class ExcelPreview(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    uploader = models.ForeignKey(settings.AUTH_USER_MODEL, models.CASCADE)
    created = models.DateTimeField(auto_now_add=True, db_index=True)
    workbook = models.BinaryField()
    fingerprint = models.CharField(max_length=64)
