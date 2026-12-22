from datetime import timedelta
from pathlib import PurePath

from django import forms
from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.core.exceptions import ValidationError
from django.db import IntegrityError, OperationalError, transaction
from django.http import FileResponse, Http404, HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST, require_safe

from .excel import MAX_FILE_SIZE, build_plan, template_bytes, write_plan
from .models import ExcelPreview, Photo, ProductCodeSequence

PREVIEW_AGE = timedelta(hours=1)


class UploadForm(forms.Form):
    workbook = forms.FileField(label="فایل اکسل", widget=forms.FileInput(attrs={"accept": ".xlsx"}))

    def clean_workbook(self):
        upload = self.cleaned_data["workbook"]
        if not upload.name.lower().endswith(".xlsx") or upload.size > MAX_FILE_SIZE:
            raise ValidationError("فایل xlsx با حجم حداکثر ۲ مگابایت انتخاب کنید.")
        return upload


@never_cache
@staff_member_required(login_url="login")
@require_safe
def excel_template(request):
    response = HttpResponse(
        template_bytes(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = 'attachment; filename="tooba-products.xlsx"'
    return response


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["GET", "HEAD", "POST"])
def import_excel(request):
    form = UploadForm(request.POST or None, request.FILES or None)
    context = {"form": form}
    if request.method == "POST" and form.is_valid():
        content = form.cleaned_data["workbook"].read()
        try:
            plan = build_plan(content)
        except ValidationError as error:
            form.add_error("workbook", error)
        else:
            context["plan"] = plan
            if not plan.errors:
                ExcelPreview.objects.filter(created__lt=timezone.now() - PREVIEW_AGE).delete()
                ExcelPreview.objects.filter(uploader=request.user).delete()
                context["preview"] = ExcelPreview.objects.create(
                    uploader=request.user, workbook=content, fingerprint=plan.fingerprint(),
                )
    return render(request, "catalog/import.html", context)


@never_cache
@staff_member_required(login_url="login")
@require_POST
def apply_excel(request, pk):
    try:
        with transaction.atomic():
            ProductCodeSequence.lock_for_write()
            preview = get_object_or_404(
                ExcelPreview.objects.select_for_update(),
                pk=pk, uploader=request.user, created__gte=timezone.now() - PREVIEW_AGE,
            )
            plan = build_plan(bytes(preview.workbook))
            if plan.errors or plan.fingerprint() != preview.fingerprint:
                raise ValidationError("کاتالوگ پس از پیش‌نمایش تغییر کرده است. فایل را دوباره بارگذاری کنید.")
            write_plan(plan)
            preview.delete()
    except ValidationError as error:
        messages.error(request, error.messages[0])
    except IntegrityError:
        messages.error(request, "ثبت کامل انجام نشد. فایل را دوباره بارگذاری و پیش‌نمایش کنید.")
    except OperationalError as error:
        if "locked" not in str(error).lower():
            raise
        messages.error(request, "کاتالوگ هم‌زمان در حال تغییر است. دوباره تلاش کنید.")
    else:
        messages.success(request, f"{len(plan.variants)} ردیف با موفقیت ثبت شد.")
    return redirect("catalog_import")


@never_cache
@staff_member_required(login_url="login")
@require_safe
def photo_file(request, pk):
    photo = get_object_or_404(Photo, pk=pk)
    content_types = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
    content_type = content_types.get(PurePath(photo.file.name).suffix) if photo.file else None
    if not content_type:
        raise Http404
    try:
        stream = photo.file.open("rb")
    except FileNotFoundError as error:
        raise Http404 from error
    return FileResponse(stream, content_type=content_type)
