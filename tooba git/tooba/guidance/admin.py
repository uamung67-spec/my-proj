from django import forms
from django.contrib import admin
from django.urls import reverse
from django.utils.html import format_html

from tooba.catalog.admin import CatalogImageField, CatalogModelAdmin, CatalogPhotoInput, catalog_admin, validate_catalog_image

from .models import CareArticle, Complement, GuideOption, GuideQuestion


@admin.register(GuideQuestion, site=catalog_admin)
class QuestionAdmin(CatalogModelAdmin):
    list_display = ("prompt", "kind", "position", "effective_weight", "enabled", "option_links")
    list_filter = ("kind", "enabled")
    readonly_fields = ("option_links",)

    def get_readonly_fields(self, request, obj=None):
        return (*self.readonly_fields, "kind") if obj else self.readonly_fields

    @admin.display(description="گزینه‌ها")
    def option_links(self, question):
        if not question or not question.pk:
            return "پس از ثبت سؤال در دسترس است."
        listing = reverse("catalog_admin:guidance_guideoption_changelist")
        add = reverse("catalog_admin:guidance_guideoption_add")
        return format_html(
            '<a href="{}?question__id__exact={}">گزینه‌ها</a> · <a href="{}?question={}">افزودن گزینه</a>',
            listing, question.pk, add, question.pk,
        )


@admin.register(GuideOption, site=catalog_admin)
class OptionAdmin(CatalogModelAdmin):
    list_display = ("label", "question", "position", "budget_limit", "enabled")
    list_filter = ("question", "enabled")
    list_select_related = ("question",)
    search_fields = ("label", "values")


@admin.register(Complement, site=catalog_admin)
class ComplementAdmin(CatalogModelAdmin):
    list_display = ("source", "target", "position", "enabled")
    list_select_related = ("source", "target")
    autocomplete_fields = ("source", "target")
    search_fields = ("source__code", "source__name", "target__code", "target__name")


class CareForm(forms.ModelForm):
    image = CatalogImageField(label="تصویر اختیاری", required=False, widget=CatalogPhotoInput)

    class Meta:
        model = CareArticle
        fields = ("title", "topic", "body", "image", "position", "published")

    def clean_image(self):
        upload = self.cleaned_data["image"]
        return validate_catalog_image(upload) if "image" in self.files and upload else upload


@admin.register(CareArticle, site=catalog_admin)
class CareAdmin(CatalogModelAdmin):
    form = CareForm
    list_display = ("title", "topic", "position", "published")
    list_filter = ("topic", "published")
    search_fields = ("title", "body")
    readonly_fields = ("image_preview",)

    @admin.display(description="پیش‌نمایش تصویر")
    def image_preview(self, article):
        if not article or not article.image:
            return "—"
        return format_html('<a href="{}">باز کردن تصویر</a>', reverse("guidance_care_image", args=[article.pk]))
