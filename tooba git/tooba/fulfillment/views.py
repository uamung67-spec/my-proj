import re

import jdatetime
from django import forms
from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST, require_safe

from tooba.cancellations.policy import current
from tooba.payments.service import jalali_display
from tooba.shop.checkout import DIGITS, ShopError
from tooba.shop.models import Order

from . import service
from .models import InstallmentReminder, Production, Shipment


class ActionForm(forms.Form):
    action = forms.ChoiceField(choices=[(item, item) for item in (
        "start", "finish", "ready", "send", "deliver", "production_date", "delivery_date", "note",
    )])
    shipment = forms.IntegerField(min_value=1, required=False)
    day = forms.CharField(required=False, max_length=20)
    note = forms.CharField(required=False, max_length=500)
    tracking = forms.CharField(required=False, max_length=100)

    def clean_day(self):
        text = self.cleaned_data["day"].translate(DIGITS)
        if not text:
            return None
        parts = re.fullmatch(r"(1[0-9]{3})[/-]([0-9]{1,2})[/-]([0-9]{1,2})", text)
        if parts:
            try:
                return jdatetime.date(*map(int, parts.groups())).togregorian()
            except ValueError:
                pass
        raise ValidationError("تاریخ شمسی معتبر وارد کنید، مانند ۱۴۰۵/۱۰/۲۷.")


def _queue(request, rows, states, title, default):
    selected = request.GET.get("status", default)
    if selected not in states.values:
        selected = default
    page = Paginator(rows.filter(status=selected), 25).get_page(request.GET.get("page"))
    return render(request, "fulfillment/queue.html", {
        "page": page, "states": states.choices, "selected": selected, "title": title,
    })


@never_cache
@staff_member_required(login_url="login")
@require_safe
def production_queue(request):
    return _queue(request, service.production_queue(), Production.Status, "صف تولید", Production.Status.WAITING)


@never_cache
@staff_member_required(login_url="login")
@require_safe
def shipping_queue(request):
    return _queue(request, service.shipment_queue(), Shipment.Status, "صف ارسال", Shipment.Status.WAITING)


@never_cache
@staff_member_required(login_url="login")
@require_safe
def overdue_list(request):
    reminders = InstallmentReminder.objects.filter(kind=InstallmentReminder.Kind.OVERDUE).select_related(
        "installment__order", "acknowledged_by",
    )
    show_history = request.GET.get("history") == "1"
    if not show_history:
        reminders = reminders.filter(acknowledged_at=None)
    page = Paginator(reminders, 25).get_page(request.GET.get("page"))
    return render(request, "fulfillment/overdue.html", {
        "page": page, "show_history": show_history,
        "alerts": [(reminder, jalali_display(reminder.due_on)) for reminder in page],
    })


@staff_member_required(login_url="login")
@require_POST
def acknowledge(request, pk):
    get_object_or_404(InstallmentReminder, pk=pk, kind=InstallmentReminder.Kind.OVERDUE)
    InstallmentReminder.objects.filter(pk=pk, acknowledged_at=None).update(
        acknowledged_at=timezone.now(), acknowledged_by=request.user,
    )
    return redirect("fulfillment_overdue")


@never_cache
@staff_member_required(login_url="login")
@require_http_methods(["GET", "HEAD", "POST"])
def order_page(request, pk):
    order = get_object_or_404(Order, pk=pk)
    form = ActionForm(request.POST if request.method == "POST" else None)
    if request.method == "POST" and form.is_valid():
        data = form.cleaned_data
        action = data["action"]
        try:
            if action in ("start", "finish"):
                service.advance_production(pk, request.user, action)
            elif action in ("ready", "send", "deliver"):
                service.advance_shipment(pk, request.user, data["shipment"], action, data["tracking"])
            else:
                service.update_customer(pk, request.user, action, data["note"], data["day"], data["shipment"])
        except ShopError as error:
            form.add_error(None, str(error))
        else:
            messages.success(request, "تغییر ثبت شد.")
            return redirect("fulfillment_order", pk=pk)
    production, shipments, overall = service.fulfillment_details(order)
    return render(request, "fulfillment/order.html", {
        "order": order, "production": production, "overall": overall, "form": form, "cancellation": current(order),
        "production_due": jalali_display(production.estimated_ready_on)
        if production and production.estimated_ready_on else "",
        "shipments": [
            (shipment, jalali_display(shipment.estimated_delivery_on) if shipment.estimated_delivery_on else "")
            for shipment in shipments
        ],
        "events": [
            (event, jalali_display(event.old_date) if event.old_date else "", jalali_display(event.new_date) if event.new_date else "")
            for event in order.fulfillment_events.select_related("actor")[:30]
        ],
    })
