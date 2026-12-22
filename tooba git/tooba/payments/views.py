from io import BytesIO

from django import forms
from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.http import FileResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_safe

from tooba.shop.checkout import ShopError

from . import service
from .models import Receipt


class DecisionForm(forms.Form):
    action = forms.ChoiceField(choices=[(value, value) for value in ("approve", "reject", "adjust", "reverse")],
                               widget=forms.HiddenInput)
    note = forms.CharField(label="توضیح", required=False, max_length=500, widget=forms.Textarea(attrs={"rows": 3}))
    amount = forms.IntegerField(label="مبلغ واقعی دریافتی به تومان", required=False, min_value=1, max_value=service.MAX_CREDIT)


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["GET", "HEAD", "POST"])
def review_page(request, pk):
    receipt = get_object_or_404(Receipt.objects.defer("image").select_related("installment__order", "reviewed_by"), pk=pk)
    order = receipt.installment.order
    form = DecisionForm(request.POST if request.method == "POST" else None)
    if request.method == "POST" and form.is_valid():
        data = form.cleaned_data
        try:
            if data["action"] == "reverse":
                changed = service.reverse_approval(pk, request.user, data["note"])
            else:
                changed = service.review(pk, request.user, data["action"], data["note"], data["amount"])
        except ShopError as error:
            form.add_error(None, str(error))
        else:
            messages.success(request, "تصمیم شما ثبت شد." if changed else "این رسید قبلاً بررسی یا اصلاح شده است.")
            return redirect("receipt_review", pk=pk)
    return render(request, "payments/review.html", {
        "receipt": receipt, "order": order, "form": form, "summary": service.summary(order),
        "entries": receipt.entries.select_related("actor"),
    })


@never_cache
@staff_member_required(login_url="login")
@require_safe
def receipt_image(request, pk):
    receipt = get_object_or_404(Receipt.objects.only("image", "image_type"), pk=pk)
    extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[receipt.image_type]
    return FileResponse(
        BytesIO(receipt.image), content_type=receipt.image_type, filename=f"receipt-{pk}.{extension}",
    )
