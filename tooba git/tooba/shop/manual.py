from dataclasses import dataclass
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from tooba.catalog.models import ProductCodeSequence, Variant

from .checkout import CONTACT_STEPS, ShopError, build_invoice, create_order, validate_contact
from .models import MAX_CART_LINES, MAX_QUANTITY, ManualOrderPreview, Order

PREVIEW_AGE = timedelta(minutes=30)
CHANNELS = (Order.Channel.PHONE, Order.Channel.IN_PERSON)


@dataclass(frozen=True)
class Line:
    variant: Variant
    quantity: int


def _validate_actor(actor):
    if not (actor.is_active and actor.is_staff):
        raise ShopError("ثبت سفارش پنل به حساب ادمین نیاز دارد.")


def _invoice(draft):
    items = draft["items"]
    ids = {item["variant"] for item in items}
    if not 1 <= len(items) <= MAX_CART_LINES or len(ids) != len(items):
        raise ShopError("حداقل یک قلم وارد کنید و هر تنوع را فقط یک بار انتخاب کنید.")
    variants = Variant.objects.orderable().select_related("product").in_bulk(ids)
    if len(variants) != len(ids):
        raise ShopError("یک یا چند تنوع دیگر قابل سفارش نیست.")
    rows = []
    for item in items:
        quantity = item["quantity"]
        if type(quantity) is not int or not 1 <= quantity <= MAX_QUANTITY:
            raise ShopError("تعداد یکی از اقلام معتبر نیست.")
        rows.append(Line(variants[item["variant"]], quantity))
    return build_invoice(rows, draft["delivery"], draft["payment_method"])


def _preview(actor, draft, invoice):
    ManualOrderPreview.objects.filter(actor=actor).delete()
    return ManualOrderPreview.objects.create(actor=actor, draft=draft, invoice=invoice)


@transaction.atomic
def preview(actor, draft):
    _validate_actor(actor)
    if draft["channel"] not in CHANNELS:
        raise ShopError("کانال سفارش باید تلفنی یا حضوری باشد.")
    contact = {step: validate_contact(step, draft["contact"][step]) for step in CONTACT_STEPS}
    ProductCodeSequence.lock_for_write()
    validated = {**draft, "contact": contact}
    return _preview(actor, validated, _invoice(validated))


@transaction.atomic
def confirm(actor, preview_id):
    _validate_actor(actor)
    ProductCodeSequence.lock_for_write()
    existing = Order.objects.filter(pk=preview_id, recorded_by=actor, channel__in=CHANNELS).first()
    if existing:
        return existing, None
    draft = ManualOrderPreview.objects.select_for_update().filter(
        actor=actor, pk=preview_id, created__gte=timezone.now() - PREVIEW_AGE,
    ).first()
    if not draft:
        raise ShopError("پیش‌نمایش در دسترس نیست. فرم سفارش را دوباره باز کنید.")
    latest = _invoice(draft.draft)
    if latest != draft.invoice:
        return None, _preview(actor, draft.draft, latest)
    order = create_order(draft.pk, latest, draft.draft["contact"], draft.draft["channel"], actor=actor)
    draft.delete()
    return order, None
