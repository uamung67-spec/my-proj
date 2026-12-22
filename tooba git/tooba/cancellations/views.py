from io import BytesIO

from django import forms
from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.core.paginator import Paginator
from django.http import FileResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_safe

from tooba.payments.service import MAX_RECEIPT_BYTES
from tooba.shop.checkout import ShopError

from . import service
from .models import Cancellation, Refund


class DecisionForm(forms.Form):
    action = forms.ChoiceField(choices=[(item, item) for item in ("approve", "reject", "refund")])
    note = forms.CharField(label="توضیح بررسی", required=False, max_length=500, widget=forms.Textarea(attrs={"rows": 3}))
    amount = forms.IntegerField(label="مبلغ واریزشده به تومان", required=False, min_value=1)
    reference = forms.CharField(label="شناسهٔ تراکنش استرداد", required=False, max_length=100)
    evidence = forms.FileField(
        label="عکس رسید برگشت وجه", required=False, widget=forms.FileInput(attrs={"accept": "image/png,image/jpeg,image/webp"}),
    )


@never_cache
@staff_member_required(login_url="login")
@require_safe
def queue(request):
    selected = request.GET.get("status", Cancellation.Status.PENDING)
    if selected not in Cancellation.Status.values:
        selected = Cancellation.Status.PENDING
    cases = Cancellation.objects.filter(status=selected).select_related("order")
    return render(request, "cancellations/queue.html", {
        "selected": selected, "states": Cancellation.Status.choices,
        "page": Paginator(cases, 25).get_page(request.GET.get("page")),
    })


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["GET", "HEAD", "POST"])
def case_page(request, pk):
    case = get_object_or_404(Cancellation.objects.select_related("order", "reviewed_by"), pk=pk)
    form = DecisionForm(
        request.POST if request.method == "POST" else None,
        request.FILES if request.method == "POST" else None,
    )
    if request.method == "POST" and form.is_valid():
        data = form.cleaned_data
        try:
            if data["action"] == "refund":
                upload = data["evidence"]
                if not upload or upload.size > MAX_RECEIPT_BYTES:
                    raise ShopError("عکس رسید برگشت وجه را با حجم حداکثر ۵ مگابایت وارد کنید.")
                changed = service.record_refund(pk, request.user, data["amount"], data["reference"], upload.read())
            else:
                changed = service.review(pk, request.user, data["action"], data["note"])
        except ShopError as error:
            form.add_error(None, str(error))
        else:
            messages.success(request, "عملیات ثبت شد." if changed else "نتیجهٔ این عملیات قبلاً ثبت شده است.")
            return redirect("cancellation_case", pk=pk)
    return render(request, "cancellations/case.html", {
        "case": case, "basis": service.case_basis(case), "form": form,
        "refund": Refund.objects.filter(cancellation=case).defer("image").select_related("recorded_by").first(),
    })


@never_cache
@staff_member_required(login_url="login")
@require_safe
def refund_image(request, pk):
    refund = get_object_or_404(Refund, cancellation_id=pk)
    extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[refund.image_type]
    return FileResponse(BytesIO(refund.image), content_type=refund.image_type, filename=f"refund-{pk}.{extension}")
