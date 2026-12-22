from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

from tooba.catalog.models import MAX_PRICE, Product, Variant, photo_path
from tooba.shop.models import Cart


class GuideQuestion(models.Model):
    class Kind(models.TextChoices):
        BUDGET = "budget", "سقف بودجه"
        USAGE = "usage", "کاربرد"
        STYLE = "style", "سبک"

    prompt = models.CharField("متن سؤال", max_length=240)
    kind = models.CharField("ویژگی", max_length=8, choices=Kind)
    position = models.PositiveSmallIntegerField("ترتیب", default=1, validators=[MinValueValidator(1)])
    weight = models.PositiveSmallIntegerField(
        "وزن امتیاز", null=True, blank=True, validators=[MaxValueValidator(100)],
        help_text="پیش‌فرض کاربرد ۲ و سبک ۱ است. بودجه یک سقف قیمت است و امتیاز ندارد.",
    )
    enabled = models.BooleanField("فعال", default=True)

    class Meta:
        ordering = ["position", "pk"]
        verbose_name = "سؤال مشاور"
        verbose_name_plural = "سؤال‌های مشاور"
        constraints = [
            models.UniqueConstraint(fields=["kind"], condition=Q(kind="budget", enabled=True), name="one_active_budget_question"),
            models.CheckConstraint(condition=~Q(kind="budget") | Q(weight__isnull=True), name="budget_question_has_no_weight"),
        ]

    @property
    def effective_weight(self):
        if self.kind == self.Kind.BUDGET:
            return 0
        return self.weight if self.weight is not None else {self.Kind.USAGE: 2, self.Kind.STYLE: 1}[self.kind]

    def __str__(self):
        return self.prompt


class GuideOption(models.Model):
    question = models.ForeignKey(GuideQuestion, models.PROTECT, related_name="options", verbose_name="سؤال")
    label = models.CharField("متن گزینه", max_length=80)
    values = models.TextField(
        "مقدارهای قابل تطبیق", max_length=800, blank=True,
        help_text="برای کاربرد یا سبک، مقدار ثبت‌شده در کاتالوگ را بنویسید. برای چند معادل، هر مقدار را در یک خط جدا وارد کنید.",
    )
    budget_limit = models.PositiveBigIntegerField(
        "سقف به تومان", null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(MAX_PRICE)],
    )
    position = models.PositiveSmallIntegerField("ترتیب", default=1, validators=[MinValueValidator(1)])
    enabled = models.BooleanField("فعال", default=True)

    class Meta:
        ordering = ["position", "pk"]
        verbose_name = "گزینهٔ مشاور"
        verbose_name_plural = "گزینه‌های مشاور"
        constraints = [models.UniqueConstraint(fields=["question", "label"], name="guide_option_unique_label")]

    def clean(self):
        if not self.question_id:
            return
        if self.question.kind == GuideQuestion.Kind.BUDGET:
            if self.budget_limit is None or self.values.strip():
                raise ValidationError("گزینهٔ بودجه فقط به یک مبلغ سقف نیاز دارد.")
        elif self.budget_limit is not None or not self.values.strip():
            raise ValidationError("گزینهٔ کاربرد یا سبک فقط به مقدارهای قابل تطبیق نیاز دارد.")

    def __str__(self):
        return self.label


class GuideSession(models.Model):
    cart = models.OneToOneField(Cart, models.CASCADE)
    fingerprint = models.CharField(max_length=64)
    token = models.CharField(max_length=16)
    index = models.PositiveSmallIntegerField(default=0)
    answers = models.JSONField(default=dict)


class ComparisonItem(models.Model):
    cart = models.ForeignKey(Cart, models.CASCADE, related_name="comparison_items")
    variant = models.ForeignKey(Variant, models.PROTECT)

    class Meta:
        ordering = ["pk"]
        constraints = [models.UniqueConstraint(fields=["cart", "variant"], name="unique_comparison_item")]


class Complement(models.Model):
    source = models.ForeignKey(Product, models.PROTECT, related_name="complements", verbose_name="محصول اصلی")
    target = models.ForeignKey(Product, models.PROTECT, related_name="+", verbose_name="محصول مکمل")
    position = models.PositiveSmallIntegerField("ترتیب", default=1, validators=[MinValueValidator(1)])
    explanation = models.CharField("دلیل پیشنهاد", max_length=180, blank=True)
    enabled = models.BooleanField("فعال", default=True)

    class Meta:
        verbose_name = "محصول مکمل"
        verbose_name_plural = "محصولات مکمل"
        ordering = ["position", "pk"]
        constraints = [
            models.UniqueConstraint(fields=["source", "target"], name="unique_guidance_complement"),
            models.CheckConstraint(condition=~Q(source=F("target")), name="complement_must_differ"),
        ]

    def __str__(self):
        return f"{self.source.code} ← {self.target.code}"


class CareArticle(models.Model):
    class Topic(models.TextChoices):
        WASH = "wash", "شست‌وشو"
        DRY = "dry", "خشک‌کردن"
        OIL = "oil", "روغن‌کاری"
        STORAGE = "storage", "نگهداری"

    title = models.CharField("عنوان", max_length=100)
    topic = models.CharField("موضوع", max_length=10, choices=Topic)
    body = models.TextField("متن آموزش", max_length=3900)
    image = models.ImageField("تصویر اختیاری", upload_to=photo_path, blank=True)
    position = models.PositiveSmallIntegerField("ترتیب", default=1, validators=[MinValueValidator(1)])
    published = models.BooleanField("انتشار در ربات", default=True)

    class Meta:
        verbose_name = "آموزش نگهداری"
        verbose_name_plural = "آموزش‌های نگهداری"
        ordering = ["position", "pk"]

    def __str__(self):
        return self.title
