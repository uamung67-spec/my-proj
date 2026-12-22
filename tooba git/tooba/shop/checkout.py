import re
import uuid
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction

from tooba.catalog.models import ProductCodeSequence, Variant

from .models import (
    FREE_SHIPPING_MINIMUM, MAX_CART_LINES, MAX_QUANTITY, Cart, CartLine, Delivery,
    Order, OrderLine, PaymentMethod, SalesSettings,
)

DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
CONTACT_STEPS = ("name", "phone", "province", "city", "address", "postcode")


class ShopError(ValueError):
    pass


def tidy(value):
    return " ".join(value.split())


def validate_contact(step, value):
    value = tidy(value)
    if step == "phone":
        value = re.sub(r"[\s()\-]", "", value.translate(DIGITS))
        if value.startswith("+98"):
            value = "0" + value[3:]
        elif value.startswith("0098"):
            value = "0" + value[4:]
        if not re.fullmatch(r"09[0-9]{9}", value):
            raise ShopError("شمارهٔ موبایل ایران را با ۰۹ وارد کنید.")
    elif step == "postcode":
        value = value.translate(DIGITS)
        if value and not re.fullmatch(r"[0-9]{10}", value):
            raise ShopError("کدپستی باید ۱۰ رقم باشد. می‌توانید این مرحله را رد کنید.")
    else:
        limit = {"name": 100, "province": 60, "city": 60, "address": 400}[step]
        if not 2 <= len(value) <= limit:
            raise ShopError(f"متن را بین ۲ تا {limit} نویسه وارد کنید.")
    return value


def parse_quantity(value):
    value = value.strip().translate(DIGITS)
    if not re.fullmatch(r"[0-9]{1,3}", value) or not 1 <= int(value) <= MAX_QUANTITY:
        raise ShopError(f"تعداد را بین ۱ و {MAX_QUANTITY} وارد کنید.")
    return int(value)


def _locked_cart(telegram_id):
    cart, _ = Cart.objects.select_for_update().get_or_create(telegram_id=telegram_id)
    return cart


def _flow(cart, step="", draft=None, quote=None):
    cart.step = step
    cart.draft = draft or {}
    cart.quote = quote or {}
    cart.save(update_fields=["step", "draft", "quote"])


@transaction.atomic
def reset(telegram_id):
    _flow(_locked_cart(telegram_id))


@transaction.atomic
def begin_search(telegram_id):
    _flow(_locked_cart(telegram_id), "search")


def _cart_rows(cart):
    return list(cart.lines.select_related("variant__product"))


def _available(line):
    return line.variant.product.is_active and line.variant.status != Variant.Status.INACTIVE


def cart_rows(telegram_id):
    cart = Cart.objects.filter(telegram_id=telegram_id).first()
    return _cart_rows(cart) if cart else []


def _checked_rows(cart):
    rows = _cart_rows(cart)
    if not rows:
        raise ShopError("سبد خرید خالی است.")
    if any(not _available(row) for row in rows):
        raise ShopError("یک یا چند قلم دیگر قابل سفارش نیست. آن‌ها را از سبد حذف کنید.")
    return rows


def _mixed(rows):
    return len({row.variant.status for row in rows}) > 1


def _set_line(cart, variant_id, mode, quantity):
    line = cart.lines.filter(variant_id=variant_id).first()
    if mode == "remove":
        if line:
            line.delete()
        return
    if not Variant.objects.orderable().filter(pk=variant_id).exists():
        raise ShopError("این تنوع دیگر قابل سفارش نیست.")
    if mode == "add":
        quantity += line.quantity if line else 0
    if not 1 <= quantity <= MAX_QUANTITY:
        raise ShopError(f"تعداد سبد برای هر تنوع بین ۱ تا {MAX_QUANTITY} است.")
    if line:
        line.quantity = quantity
        line.save(update_fields=["quantity"])
    elif mode == "set":
        raise ShopError("این قلم دیگر در سبد نیست.")
    elif cart.lines.count() >= MAX_CART_LINES:
        raise ShopError(f"سبد خرید حداکثر {MAX_CART_LINES} قلم متفاوت می‌پذیرد.")
    else:
        CartLine.objects.create(cart=cart, variant_id=variant_id, quantity=quantity)


@transaction.atomic
def change_cart(telegram_id, variant_id, mode):
    cart = _locked_cart(telegram_id)
    _set_line(cart, variant_id, mode, 1)
    _flow(cart)


@transaction.atomic
def ask_quantity(telegram_id, variant_id, mode):
    cart = _locked_cart(telegram_id)
    if not Variant.objects.orderable().filter(pk=variant_id).exists():
        raise ShopError("این تنوع دیگر قابل سفارش نیست.")
    if mode == "set" and not cart.lines.filter(variant_id=variant_id).exists():
        raise ShopError("این قلم دیگر در سبد نیست.")
    _flow(cart, "quantity", {"variant_id": variant_id, "mode": mode})


@transaction.atomic
def begin_checkout(telegram_id):
    cart = _locked_cart(telegram_id)
    _checked_rows(cart)
    if not SalesSettings.objects.filter(pk=1).exists():
        raise ShopError("تعرفهٔ فروشگاه هنوز تنظیم نشده است. بعداً دوباره تلاش کنید.")
    _flow(cart, "name")


def _after_contact(cart, draft):
    rows = _checked_rows(cart)
    draft["mixed"] = _mixed(rows)
    if not draft["mixed"]:
        draft["delivery"] = str(Delivery.TOGETHER)
        _flow(cart, "payment", draft)
    else:
        _flow(cart, "delivery", draft)
    return cart.step


@transaction.atomic
def submit_text(telegram_id, text):
    cart = _locked_cart(telegram_id)
    if cart.step == "search":
        query = tidy(text)
        if not 1 <= len(query) <= 120:
            raise ShopError("برای جست‌وجو، حداکثر ۱۲۰ نویسه وارد کنید.")
        cart.search_term = query
        cart.save(update_fields=["search_term"])
        _flow(cart)
        return "results"
    if cart.step == "quantity":
        value = parse_quantity(text)
        _set_line(cart, cart.draft["variant_id"], cart.draft["mode"], value)
        _flow(cart)
        return "cart"
    if cart.step not in CONTACT_STEPS:
        raise ShopError("از منوی ربات گزینه‌ای را انتخاب کنید.")
    draft = {**cart.draft, cart.step: validate_contact(cart.step, text)}
    if cart.step == "postcode":
        return _after_contact(cart, draft)
    next_step = CONTACT_STEPS[CONTACT_STEPS.index(cart.step) + 1]
    _flow(cart, next_step, draft)
    return next_step


@transaction.atomic
def skip_postcode(telegram_id):
    cart = _locked_cart(telegram_id)
    if cart.step != "postcode":
        raise ShopError("این دکمه مربوط به مرحلهٔ قبلی است.")
    return _after_contact(cart, {**cart.draft, "postcode": ""})


@transaction.atomic
def select_delivery(telegram_id, delivery):
    cart = _locked_cart(telegram_id)
    if cart.step != "delivery" or delivery not in Delivery.values:
        raise ShopError("این انتخاب معتبر نیست.")
    if delivery == Delivery.SEPARATE and not _mixed(_checked_rows(cart)):
        raise ShopError("ارسال جدا فقط برای سبد ترکیبی ممکن است.")
    _flow(cart, "payment", {**cart.draft, "delivery": delivery})


def _invoice(cart, payment_method):
    rows = _checked_rows(cart)
    delivery = cart.draft["delivery"]
    if cart.draft["mixed"] != _mixed(rows):
        raise ShopError("ترکیب سبد تغییر کرده است. ثبت سفارش را از سبد دوباره آغاز کنید.")
    return build_invoice(rows, delivery, payment_method)


def build_invoice(rows, delivery, payment_method):
    if not rows or any(not _available(row) for row in rows):
        raise ShopError("یک یا چند قلم قابل سفارش نیست.")
    if delivery == Delivery.SEPARATE and not _mixed(rows):
        raise ShopError("ارسال جدا فقط برای سبد ترکیبی ممکن است.")
    if delivery not in Delivery.values or payment_method not in PaymentMethod.values:
        raise ShopError("روش ارسال یا پرداخت معتبر نیست.")
    settings = SalesSettings.objects.filter(pk=1).first()
    if not settings:
        raise ShopError("تعرفهٔ فروشگاه هنوز تنظیم نشده است.")
    items = []
    for row in rows:
        variant = row.variant
        shipment = OrderLine.Shipment.TOGETHER
        if delivery == Delivery.SEPARATE:
            shipment = (OrderLine.Shipment.AVAILABLE if variant.status == Variant.Status.AVAILABLE
                        else OrderLine.Shipment.MADE)
        items.append({
            "variant_id": variant.pk, "product_code": variant.product.code, "variant_code": variant.code,
            "name": variant.product.name, "title": variant.title, "status_at_order": variant.status,
            "quantity": row.quantity, "unit_price": variant.price, "shipment": str(shipment),
        })
    items_total = sum(item["quantity"] * item["unit_price"] for item in items)
    shipment_count = 2 if delivery == Delivery.SEPARATE else 1
    free_shipments = int(items_total >= FREE_SHIPPING_MINIMUM)
    shipping_cost = settings.shipping_tariff * (shipment_count - free_shipments)
    rate = settings.installment_rate if payment_method == PaymentMethod.INSTALLMENTS else Decimal("0.00")
    fee = int((items_total * rate / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return {
        "items": items, "payment_method": payment_method, "delivery": delivery,
        "shipment_count": shipment_count, "free_shipments": free_shipments, "items_total": items_total,
        "shipping_tariff": settings.shipping_tariff, "shipping_cost": shipping_cost,
        "installment_rate": str(rate), "installment_fee": fee, "total": items_total + shipping_cost + fee,
    }


def _save_quote(cart, invoice):
    quote = {
        "token": uuid.uuid4().hex,
        "contact": {step: cart.draft[step] for step in CONTACT_STEPS},
        **invoice,
    }
    _flow(cart, "confirm", cart.draft, quote)
    return quote


@transaction.atomic
def select_payment(telegram_id, method):
    ProductCodeSequence.lock_for_write()
    cart = _locked_cart(telegram_id)
    if cart.step != "payment" or method not in PaymentMethod.values:
        raise ShopError("این روش پرداخت در این مرحله در دسترس نیست.")
    return _save_quote(cart, _invoice(cart, method))


@transaction.atomic
def confirm_order(telegram_id, token):
    try:
        order_id = uuid.UUID(hex=token)
    except ValueError as error:
        raise ShopError("شناسهٔ صورتحساب معتبر نیست.") from error
    ProductCodeSequence.lock_for_write()
    cart = _locked_cart(telegram_id)
    existing = Order.objects.filter(pk=order_id, telegram_id=telegram_id).first()
    if existing:
        return existing, None
    if cart.step != "confirm" or token != cart.quote.get("token"):
        raise ShopError("این صورتحساب دیگر فعال نیست. از سبد خرید دوباره شروع کنید.")
    invoice = _invoice(cart, cart.quote["payment_method"])
    if invoice != {key: value for key, value in cart.quote.items() if key not in ("token", "contact")}:
        return None, _save_quote(cart, invoice)
    order = create_order(
        order_id, invoice, cart.draft, Order.Channel.TELEGRAM, telegram_id=telegram_id,
    )
    cart.lines.all().delete()
    _flow(cart)
    return order, None


@transaction.atomic
def create_order(order_id, invoice, contact, channel, *, telegram_id=None, actor=None):
    from tooba.fulfillment.service import initialize
    from tooba.payments.service import create_plan

    order = Order.objects.create(
        id=order_id, telegram_id=telegram_id, channel=channel, recorded_by=actor,
        customer_name=contact["name"], **{step: contact[step] for step in CONTACT_STEPS[1:]},
        **{key: value for key, value in invoice.items() if key != "items"},
    )
    OrderLine.objects.bulk_create([OrderLine(order=order, **item) for item in invoice["items"]])
    create_plan(order)
    initialize(order)
    return order
