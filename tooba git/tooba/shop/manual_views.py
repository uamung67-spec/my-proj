from django import forms
from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from tooba.catalog.models import Variant
from tooba.payments import service as payments

from . import manual
from .checkout import CONTACT_STEPS, ShopError
from .models import MAX_CART_LINES, MAX_QUANTITY, Delivery, Order, PaymentMethod


class ManualContactForm(forms.Form):
    channel = forms.ChoiceField(label="کانال ثبت", choices=[(key, key.label) for key in manual.CHANNELS])
    name = forms.CharField(label="نام گیرنده", max_length=100)
    phone = forms.CharField(label="شمارهٔ موبایل", max_length=25)
    province = forms.CharField(label="استان", max_length=60)
    city = forms.CharField(label="شهر", max_length=60)
    address = forms.CharField(label="نشانی", max_length=400)
    postcode = forms.CharField(label="کدپستی اختیاری", max_length=10, required=False)
    delivery = forms.ChoiceField(label="روش ارسال", choices=Delivery.choices, initial=Delivery.TOGETHER)
    payment_method = forms.ChoiceField(label="روش پرداخت", choices=PaymentMethod.choices)


class VariantChoice(forms.ModelChoiceField):
    def label_from_instance(self, obj):
        return f"{obj.code} · {obj.product.name} {obj.title} · {obj.price:,} تومان"


class ManualLineForm(forms.Form):
    variant = VariantChoice(label="تنوع", queryset=Variant.objects.none())
    quantity = forms.IntegerField(label="تعداد", min_value=1, max_value=MAX_QUANTITY)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["variant"].queryset = Variant.objects.orderable().select_related("product")


ManualLines = forms.formset_factory(
    ManualLineForm, extra=MAX_CART_LINES, max_num=MAX_CART_LINES, validate_max=True, absolute_max=MAX_CART_LINES,
)


class ManualReceiptForm(forms.Form):
    evidence = forms.FileField(label="عکس رسید JPEG، PNG یا WebP تا ۵ مگابایت")

    def clean_evidence(self):
        upload = self.cleaned_data["evidence"]
        if upload.size > payments.MAX_RECEIPT_BYTES:
            raise forms.ValidationError("حجم عکس از ۵ مگابایت بیشتر است.")
        return upload


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["GET", "HEAD", "POST"])
def manual_order(request):
    contact = ManualContactForm(request.POST if request.method == "POST" else None)
    lines = ManualLines(request.POST if request.method == "POST" else None, prefix="lines")
    if request.method == "POST" and contact.is_valid() and lines.is_valid():
        fields = contact.cleaned_data
        try:
            item = manual.preview(request.user, {
                "channel": fields["channel"], "delivery": fields["delivery"], "payment_method": fields["payment_method"],
                "contact": {key: fields[key] for key in CONTACT_STEPS},
                "items": [{"variant": data["variant"].pk, "quantity": data["quantity"]} for data in lines.cleaned_data if data],
            })
        except ShopError as error:
            contact.add_error(None, str(error))
        else:
            return render(request, "shop/manual_preview.html", {"preview": item})
    if lines.forms:
        field = lines.forms[0].fields["variant"]
        # The rows share one catalog. Keep each field's queryset for POST validation.
        choices = [(value, label) for value, label in field.choices]
        for line in lines:
            line.fields["variant"].widget.choices = choices
    return render(request, "shop/manual_order.html", {"contact": contact, "lines": lines})


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["POST"])
def confirm_manual_order(request, pk):
    try:
        order, refreshed = manual.confirm(request.user, pk)
    except ShopError as error:
        messages.error(request, str(error))
        return redirect("manual_order")
    if refreshed:
        return render(request, "shop/manual_preview.html", {"preview": refreshed, "refreshed": True})
    return redirect("catalog_admin:shop_order_change", object_id=order.pk)


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["GET", "HEAD", "POST"])
def manual_receipt(request, pk):
    order = get_object_or_404(Order, pk=pk, channel__in=manual.CHANNELS)
    form = ManualReceiptForm(
        request.POST if request.method == "POST" else None,
        request.FILES if request.method == "POST" else None,
    )
    if request.method == "POST" and form.is_valid():
        try:
            payments.upload_manual_receipt(pk, request.user, form.cleaned_data["evidence"].read())
        except ShopError as error:
            form.add_error(None, str(error))
        else:
            messages.success(request, "رسید ثبت شد و در انتظار بررسی است.")
            return redirect("manual_receipt", pk=pk)
    return render(request, "shop/manual_receipt.html", {"order": order, "form": form, "result": payments.summary(order)})
