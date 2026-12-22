from django import forms
from django.contrib import admin
from django.db import transaction
from django.urls import reverse
from django.utils.html import format_html

from tooba.catalog.admin import CatalogModelAdmin, catalog_admin
from tooba.catalog.models import ProductCodeSequence
from tooba.shop.checkout import DIGITS

from .models import Installment, LedgerEntry, PaymentDestination, Receipt


class DestinationForm(forms.ModelForm):
    card_number = forms.RegexField(r"\A[0-9]{16}\Z", label="شماره کارت مقصد", max_length=16)

    class Meta:
        model = PaymentDestination
        fields = ("card_number", "account_name")

    def __init__(self, data=None, *args, **kwargs):
        if data is not None:
            data = data.copy()
            data["card_number"] = data.get("card_number", "").translate(DIGITS).replace(" ", "").replace("-", "")
        super().__init__(data, *args, **kwargs)


@admin.register(PaymentDestination, site=catalog_admin)
class DestinationAdmin(CatalogModelAdmin):
    form = DestinationForm

    def has_view_permission(self, request, obj=None):
        return super().has_view_permission(request, obj) and request.user.is_superuser

    has_module_permission = has_change_permission = has_view_permission

    def has_add_permission(self, request):
        return self.has_view_permission(request) and not PaymentDestination.objects.exists()

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        ProductCodeSequence.lock_for_write()
        obj.pk = 1
        if change:
            obj.save(update_fields=["card_number", "account_name"])
        else:
            PaymentDestination.objects.get_or_create(pk=1, defaults={
                "card_number": obj.card_number, "account_name": obj.account_name,
            })


class FinancialHistoryAdmin(CatalogModelAdmin):
    order_relation = ""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def get_search_results(self, request, queryset, search_term):
        try:
            order_id = UUID(search_term.upper().removeprefix("TW-"))
        except ValueError:
            return super().get_search_results(request, queryset, search_term)
        return queryset.filter(**{self.order_relation: order_id}), False


@admin.register(Installment, site=catalog_admin)
class InstallmentAdmin(FinancialHistoryAdmin):
    order_relation = "order_id"
    list_display = ("order", "number", "amount", "due_on")
    list_select_related = ("order",)
    search_fields = ("order__id__exact", "order__phone")


@admin.register(Receipt, site=catalog_admin)
class ReceiptAdmin(FinancialHistoryAdmin):
    order_relation = "installment__order_id"
    list_display = ("id", "order_reference", "installment", "expected_amount", "status", "created", "review_link")
    list_filter = ("status",)
    list_select_related = ("installment__order",)
    search_fields = ("installment__order__id__exact", "installment__order__phone")
    readonly_fields = ("review_link", "created")
    fields = ("installment", "expected_amount", "status", "created", "submitted_by", "reviewed_at", "reviewed_by", "review_note", "review_link")

    def get_queryset(self, request):
        return super().get_queryset(request).defer("image")

    @admin.display(description="سفارش")
    def order_reference(self, receipt):
        return receipt.installment.order.reference

    @admin.display(description="رسید و بررسی")
    def review_link(self, receipt):
        return format_html('<a href="{}">باز کردن</a>', reverse("receipt_review", args=[receipt.pk]))


@admin.register(LedgerEntry, site=catalog_admin)
class LedgerAdmin(FinancialHistoryAdmin):
    order_relation = "receipt__installment__order_id"
    list_display = ("receipt", "kind", "amount", "actor", "created")
    list_select_related = ("receipt", "actor")
    search_fields = ("receipt__installment__order__id__exact", "receipt__installment__order__phone")
    readonly_fields = ("created",)

    def get_queryset(self, request):
        return super().get_queryset(request).defer("receipt__image")
from uuid import UUID

