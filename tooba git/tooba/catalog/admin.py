from django import forms
from django.contrib import admin
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef
from django.urls import reverse
from django.utils.html import format_html

from tooba.panel.views import can_enter_panel

from .models import MAX_PRICE, Category, Photo, Product, ProductCodeSequence, Variant


class CatalogAdminSite(admin.AdminSite):
    site_header = "کاتالوگ طوبی وود"
    site_title = "مدیریت کاتالوگ"
    site_url = "/"

    def has_permission(self, request):
        return can_enter_panel(request.user)


catalog_admin = CatalogAdminSite(name="catalog_admin")


class CatalogModelAdmin(admin.ModelAdmin):
    def has_module_permission(self, request):
        return can_enter_panel(request.user)

    def has_view_permission(self, request, obj=None):
        return can_enter_panel(request.user)

    has_add_permission = has_change_permission = has_view_permission

    def has_delete_permission(self, request, obj=None):
        return False

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        ProductCodeSequence.lock_for_write()
        super().save_model(request, obj, form, change)


@admin.register(Category, site=catalog_admin)
class CategoryAdmin(CatalogModelAdmin):
    search_fields = ["name"]


class CodedAdmin(CatalogModelAdmin):
    readonly_fields = ("code",)


@admin.register(Product, site=catalog_admin)
class ProductAdmin(CodedAdmin):
    readonly_fields = ("code", "catalog_links")
    list_display = ("code", "name", "category", "is_active", "published")
    list_filter = ("is_active", "category")
    search_fields = ("code", "name", "variants__code")
    list_select_related = ("category",)

    def get_queryset(self, request):
        orderable = Variant.objects.orderable().filter(product=OuterRef("pk"))
        return super().get_queryset(request).annotate(has_orderable_variant=Exists(orderable))

    @admin.display(boolean=True, description="قابل نمایش به مشتری")
    def published(self, product):
        return product.is_active and product.has_orderable_variant

    @admin.display(description="تنوع و تصاویر")
    def catalog_links(self, product):
        if not product or not product.pk:
            return "بعد از ثبت محصول در دسترس است."
        variants = reverse("catalog_admin:catalog_variant_changelist")
        photos = reverse("catalog_admin:catalog_photo_changelist")
        add_variant = reverse("catalog_admin:catalog_variant_add")
        add_photo = reverse("catalog_admin:catalog_photo_add")
        add_complement = reverse("catalog_admin:guidance_complement_add")
        return format_html(
            '<a href="{}?product__id__exact={}">تنوع‌ها</a> · '
            '<a href="{}?product={}">افزودن تنوع</a> · '
            '<a href="{}?product__id__exact={}">عکس‌ها</a> · '
            '<a href="{}?product={}">افزودن عکس</a> · '
            '<a href="{}?source={}">افزودن مکمل</a>',
            variants, product.pk, add_variant, product.pk, photos, product.pk, add_photo, product.pk, add_complement, product.pk,
        )

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if not change:
            obj.assign_code()
        super().save_model(request, obj, form, change)


class VariantForm(forms.ModelForm):
    price = forms.IntegerField(label="قیمت (تومان)", min_value=1, max_value=MAX_PRICE)

    class Meta:
        model = Variant
        exclude = ("code",)


@admin.register(Variant, site=catalog_admin)
class VariantAdmin(CodedAdmin):
    form = VariantForm
    list_display = ("code", "product", "title", "price", "status")
    list_filter = ("status",)
    search_fields = ("code", "product__name", "product__code", "title")
    list_select_related = ("product",)

    def get_readonly_fields(self, request, obj=None):
        return ("code", "product") if obj else ("code",)

    def save_model(self, request, obj, form, change):
        with transaction.atomic():
            if not change:
                ProductCodeSequence.lock_for_write()
                obj.assign_code()
            super().save_model(request, obj, form, change)


class CatalogPhotoInput(forms.ClearableFileInput):
    template_name = "catalog/photo_input.html"


class CatalogImageField(forms.ImageField):
    def to_python(self, data):
        if data and data.size > 5 * 1024 * 1024:
            raise ValidationError("اندازهٔ عکس از ۵ مگابایت بیشتر است.")
        return super().to_python(data)


def validate_catalog_image(upload):
    extensions = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
    image = upload.image
    if image.format not in extensions or image.width * image.height > 24_000_000:
        raise ValidationError("فرمت یا ابعاد عکس پذیرفتنی نیست.")
    upload.name = "photo." + extensions[image.format]
    return upload


class PhotoForm(forms.ModelForm):
    file = CatalogImageField(
        label="فایل عکس", required=False,
        widget=CatalogPhotoInput,
        help_text="JPEG، PNG یا WebP تا ۵ مگابایت. برای جایگزینی با لینک، فایل فعلی را پاک کنید.",
    )

    class Meta:
        model = Photo
        fields = ("product", "position", "url", "file")

    def clean_file(self):
        upload = self.cleaned_data["file"]
        if "file" not in self.files or not upload:
            return upload
        return validate_catalog_image(upload)

    def clean(self):
        values = super().clean()
        if "file" in values and "url" in values and bool(values["file"]) == bool(values["url"]):
            raise ValidationError("یک لینک HTTPS یا یک فایل عکس وارد کنید.")
        return values


@admin.register(Photo, site=catalog_admin)
class PhotoAdmin(CatalogModelAdmin):
    form = PhotoForm
    list_display = ("product", "position", "source")
    readonly_fields = ("source",)
    search_fields = ("product__name", "product__code")
    list_select_related = ("product",)
    actions = None

    def has_delete_permission(self, request, obj=None):
        return can_enter_panel(request.user)

    def delete_model(self, request, obj):
        ProductCodeSequence.lock_for_write()
        super().delete_model(request, obj)

    @admin.display(description="مشاهده عکس")
    def source(self, photo):
        if not photo or not (photo.file or photo.url):
            return "—"
        url = reverse("catalog_photo", args=[photo.pk]) if photo.file else photo.url
        return format_html('<a href="{}" rel="noopener noreferrer">باز کردن</a>', url)
