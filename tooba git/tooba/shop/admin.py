from django.contrib import admin
from django.db import transaction
from django.urls import reverse
from django.utils.html import format_html

from tooba.catalog.admin import CatalogModelAdmin, catalog_admin
from tooba.catalog.models import ProductCodeSequence

from .models import Order, OrderLine, SalesSettings


@admin.register(SalesSettings, site=catalog_admin)
class SalesSettingsAdmin(CatalogModelAdmin):
    def has_add_permission(self, request):
        return super().has_add_permission(request) and not SalesSettings.objects.exists()

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        ProductCodeSequence.lock_for_write()
        obj.pk = 1
        if change:
            obj.save(update_fields=["shipping_tariff", "installment_rate"])
        else:
            SalesSettings.objects.get_or_create(pk=1, defaults={
                "shipping_tariff": obj.shipping_tariff,
                "installment_rate": obj.installment_rate,
            })


class OrderLineInline(admin.TabularInline):
    model = OrderLine
    extra = 0
    can_delete = False
    fields = ("product_code", "variant_code", "name", "title", "quantity", "unit_price", "status_at_order", "shipment")
    readonly_fields = fields

    def has_add_permission(self, request, obj):
        return False

    def has_view_permission(self, request, obj=None):
        return catalog_admin.has_permission(request)


@admin.register(Order, site=catalog_admin)
class OrderAdmin(CatalogModelAdmin):
    inlines = [OrderLineInline]
    list_display = ("reference", "created", "customer_name", "status", "payment_method", "delivery", "total")
    search_fields = ("id__exact", "customer_name", "phone", "telegram_id__exact")
    list_filter = ("channel", "payment_method", "delivery")
    readonly_fields = ("reference", "created", "receipt_list", "fulfillment_link", "cancellation_link")

    @admin.display(description="لغو و استرداد")
    def cancellation_link(self, order):
        case = order.cancellations.first()
        if not case:
            return "درخواستی ثبت نشده است."
        return format_html('<a href="{}">{}</a>', reverse("cancellation_case", args=[case.pk]), case.get_status_display())

    @admin.display(description="تولید و ارسال")
    def fulfillment_link(self, order):
        return format_html('<a href="{}">مدیریت تولید و ارسال این سفارش</a>', reverse("fulfillment_order", args=[order.pk]))

    @admin.display(description="رسیدهای این سفارش")
    def receipt_list(self, order):
        url = reverse("catalog_admin:payments_receipt_changelist")
        if order.channel in (Order.Channel.PHONE, Order.Channel.IN_PERSON):
            upload = reverse("manual_receipt", args=[order.pk])
            return format_html('<a href="{}?q={}">مشاهده و بررسی رسیدها</a> · <a href="{}">ثبت عکس رسید</a>',
                               url, order.reference, upload)
        return format_html('<a href="{}?q={}">مشاهده و بررسی رسیدها</a>', url, order.reference)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def get_search_results(self, request, queryset, search_term):
        if search_term.upper().startswith("TW-"):
            search_term = search_term[3:]
        return super().get_search_results(request, queryset, search_term)
