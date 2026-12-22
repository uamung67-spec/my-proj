import re
from decimal import Decimal
from uuid import UUID

from aiogram import F, Router
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command, CommandStart
from aiogram.types import BufferedInputFile, CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from asgiref.sync import sync_to_async

from tooba.catalog.models import Variant

from . import catalog, checkout
from .checkout import ShopError
from .models import Delivery, PaymentMethod

FA_DIGITS = str.maketrans("0123456789,", "۰۱۲۳۴۵۶۷۸۹٬")
CONTACT_PROMPTS = {
    "name": "نام و نام خانوادگی گیرنده را بنویسید.",
    "phone": "شمارهٔ موبایل گیرنده را بفرستید.",
    "province": "استان مقصد را بنویسید.",
    "city": "شهر مقصد را بنویسید.",
    "address": "نشانی کامل، شامل خیابان، پلاک و واحد را بنویسید.",
    "postcode": "کدپستی ۱۰ رقمی را بنویسید یا این مرحله را رد کنید.",
}


async def db(function, *args):
    return await sync_to_async(function)(*args)


def amount(value):
    return f"{value:,}".translate(FA_DIGITS)


def button(label, action, *parts):
    return InlineKeyboardButton(
        text=label, callback_data="shop:" + ":".join(map(str, (action, *parts))),
    )


def keyboard(rows):
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def menu():
    from tooba.cancellations.service import support_url
    from tooba.guidance.telegram import guidance_button, support_button

    return keyboard([
        [button("دسته‌های محصولات", "categories", 0), button("جست‌وجو", "search")],
        [button("سبد خرید", "cart"), button("سفارش‌های من", "orders", 0)],
        [guidance_button("مشاور خرید", "start"), guidance_button("مقایسه", "compare")],
        [guidance_button("آموزش نگهداری", "care", 0), support_button(await db(support_url))],
    ])


def footer(*rows):
    return [*rows, [button("منوی اصلی", "home")]]


def pagination(action, page, more, *prefix):
    row = []
    if page:
        row.append(button("قبلی", action, *prefix, page - 1))
    if more:
        row.append(button("بعدی", action, *prefix, page + 1))
    return [row] if row else []


def one_line(value, limit):
    value = checkout.tidy(value)
    return value if len(value) <= limit else value[:limit - 1] + "…"


async def start(message: Message):
    await db(checkout.reset, message.from_user.id)
    await message.answer("به طوبی وود خوش آمدید.", reply_markup=await menu())


async def cancel(message: Message):
    await db(checkout.reset, message.from_user.id)
    await message.answer("این مرحله لغو شد. اقلام سبد خرید باقی ماندند.", reply_markup=await menu())


async def show_categories(message, page):
    categories, more = await db(catalog.categories, page)
    rows = [[button(category.name, "category", category.pk, 0)] for category in categories]
    await message.answer("دسته‌های محصولات" if rows else "در این صفحه دسته‌ای برای نمایش نیست.",
                         reply_markup=keyboard(footer(*rows, *pagination("categories", page, more))))


async def show_category(message, category_id, page):
    products, more = await db(catalog.products, category_id, page)
    rows = [[button(f"{one_line(product.name, 60)} · {product.code}", "product", product.pk, 0)] for product in products]
    await message.answer("محصولات دسته" if rows else "در این صفحه محصولی برای نمایش نیست.", reply_markup=keyboard(footer(
        *rows, *pagination("category", page, more, category_id), [button("دسته‌ها", "categories", 0)],
    )))


async def show_results(message, user_id, page):
    query, results, more = await db(catalog.search, user_id, page)
    rows = [
        [button(f"{one_line(name, 60)} · {sku or code}", "variant", variant_id)] if variant_id else
        [button(f"{one_line(name, 60)} · {code}", "product", product_id, 0)]
        for product_id, (_, name, code, variant_id, sku) in results
    ]
    text = f"نتیجهٔ جست‌وجوی «{query}»" if rows else "محصول قابل سفارشی برای این جست‌وجو پیدا نشد."
    await message.answer(text, reply_markup=keyboard(footer(
        *rows, *pagination("results", page, more), [button("جست‌وجوی تازه", "search")],
    )))


async def show_product(message, product_id, page):
    from tooba.guidance.service import has_complements
    from tooba.guidance.telegram import guidance_button

    product, variants, more, photos = await db(catalog.product_card, product_id, page)
    if not product:
        raise ShopError("این محصول دیگر در کاتالوگ فعال نیست.")
    rows = [[button(
        f"{one_line(variant.title or variant.code, 45)} · {amount(variant.price)} تومان",
        "variant", variant.pk,
    )] for variant in variants]
    if photos:
        rows.append([button(f"عکس‌ها ({amount(photos)})", "photo", product.pk, 0)])
    extra = []
    if product.description:
        extra.append(button("توضیحات", "description", product.pk))
    if product.care:
        extra.append(button("روش نگهداری", "care", product.pk))
    if extra:
        rows.append(extra)
    if await db(has_complements, product_id):
        rows.append([guidance_button("محصولات مکمل", "complement", product_id, 0)])
    await message.answer(
        f"{product.name}\nکد محصول: {product.code}\nدسته: {product.category.name}\nیکی از تنوع‌ها را انتخاب کنید.",
        reply_markup=keyboard(footer(*rows, *pagination("product", page, more, product_id))),
    )


async def show_variant(message, variant_id):
    from tooba.guidance.telegram import guidance_button

    variant = await db(catalog.variant_card, variant_id)
    if not variant:
        raise ShopError("این تنوع دیگر قابل سفارش نیست.")
    attributes = [
        f"{variant.product.name} · {variant.title or variant.code}",
        f"کد تنوع: {variant.code}", f"وضعیت: {variant.get_status_display()}",
        f"قیمت واحد: {amount(variant.price)} تومان",
    ]
    attributes.extend(f"{label}: {value}" for label, value in (
        ("ابعاد", variant.dimensions), ("جنس", variant.material),
        ("کاربرد", variant.usage), ("سبک", variant.style),
    ) if value)
    await message.answer("\n".join(attributes), reply_markup=keyboard(footer(
        [button("افزودن یک عدد", "add", variant.pk), button("افزودن با تعداد دلخواه", "quantity", variant.pk)],
        [guidance_button("افزودن به مقایسه", "add", variant.pk)],
        [button("بازگشت به محصول", "product", variant.product_id, 0), button("سبد خرید", "cart")],
    )))


async def show_gallery(message, product_id, page):
    result = await db(catalog.product_photo, product_id, page)
    if not result:
        raise ShopError("عکس فعالی برای نمایش در این صفحه نیست.")
    name, photo, filename, more = result
    rows = keyboard(footer(
        *pagination("photo", page, more, product_id), [button("بازگشت به محصول", "product", product_id, 0)],
    ))
    source = photo
    if filename:
        source = BufferedInputFile(photo, filename=filename) if len(photo) <= 5 * 1024 * 1024 else None
    if isinstance(source, (str, BufferedInputFile)):
        try:
            await message.answer_photo(source, caption=f"{name} · عکس {amount(page + 1)}", reply_markup=rows)
            return
        except TelegramBadRequest:
            pass
    await message.answer("این عکس اکنون قابل نمایش نیست.", reply_markup=rows)


async def show_cart(message, user_id, notice=""):
    lines = await db(checkout.cart_rows, user_id)
    text = [notice] if notice else []
    text.append("سبد خرید")
    rows = []
    subtotal = 0
    for line in lines:
        variant = line.variant
        label = one_line(f"{variant.product.name} {variant.title}", 59)
        if variant.product.is_active and variant.status != Variant.Status.INACTIVE:
            subtotal += variant.price * line.quantity
            text.append(f"{variant.code} · {label} × {amount(line.quantity)} · {amount(variant.price)} تومان برای هر عدد")
            rows.append([button(f"تعداد {variant.code}", "edit", variant.pk), button(f"حذف {variant.code}", "remove", variant.pk)])
        else:
            text.append(f"{variant.code} · {label} · دیگر قابل سفارش نیست.")
            rows.append([button(f"حذف {variant.code}", "remove", variant.pk)])
    if lines:
        text.append(f"جمع اقلام قابل سفارش: {amount(subtotal)} تومان")
        rows.append([button("ادامه و ثبت سفارش", "checkout")])
    else:
        text.append("سبد خالی است.")
    await message.answer("\n".join(text), reply_markup=keyboard(footer(*rows)))


async def prompt(message, step):
    rows = []
    if step in CONTACT_PROMPTS:
        text = CONTACT_PROMPTS[step]
        if step == "postcode":
            rows.append([button("بدون کدپستی", "skip")])
    elif step == "delivery":
        text = "سبد شامل کالای موجود و قابل تولید است. ارسال یکجا پس از آماده‌شدن همهٔ کالاها انجام می‌شود."
        rows = [[button(str(label), "delivery", key)] for key, label in Delivery.choices]
    elif step == "payment":
        text = "روش پرداخت را برای محاسبهٔ صورتحساب انتخاب کنید."
        rows = [[button(str(label), "payment", key)] for key, label in PaymentMethod.choices]
    else:
        text = "تعداد را وارد کنید."
    rows.append([button("لغو و بازگشت به سبد", "cart")])
    await message.answer(text, reply_markup=keyboard(rows))


def invoice_text(quote):
    rows = [
        f"{item['variant_code']} · {one_line(item['name'] + ' ' + item['title'], 58)}"
        f" × {amount(item['quantity'])} · {amount(item['unit_price'] * item['quantity'])} تومان"
        for item in quote["items"]
    ]
    free = f" · {amount(quote['free_shipments'])} مرسوله رایگان" if quote["free_shipments"] else ""
    rate = Decimal(quote["installment_rate"])
    rate_label = (format(rate.normalize(), "f").translate(FA_DIGITS).replace(".", "٫") + "٪")
    rows.extend([
        f"جمع محصولات: {amount(quote['items_total'])} تومان",
        f"{Delivery(quote['delivery']).label} · {amount(quote['shipment_count'])} مرسوله{free}",
        f"هزینهٔ ارسال در صورتحساب: {amount(quote['shipping_cost'])} تومان",
        f"روش پرداخت: {PaymentMethod(quote['payment_method']).label}",
        f"کارمزد ({rate_label}): {amount(quote['installment_fee'])} تومان",
        f"مبلغ نهایی: {amount(quote['total'])} تومان",
    ])
    return "\n".join(rows)


async def show_quote(message, quote, changed=False):
    contact = quote["contact"]
    postcode = f" · کدپستی {contact['postcode']}" if contact["postcode"] else ""
    heading = "اطلاعات سفارش تغییر کرده است. صورتحساب تازه را بررسی و تأیید کنید." if changed else "پیش‌نمایش صورتحساب"
    await message.answer(
        f"{heading}\n\n{invoice_text(quote)}\n\nگیرنده: {contact['name']} · {contact['phone']}\n"
        f"نشانی: {contact['province']}، {contact['city']}، {contact['address']}{postcode}",
        reply_markup=keyboard([
            [button("تأیید نهایی سفارش", "confirm", quote["token"])],
            [button("بازگشت به سبد", "cart")],
        ]),
    )


async def show_orders(message, user_id, page):
    orders, more = await db(catalog.orders, user_id, page)
    rows = [[button(f"{order.reference} · {amount(order.total)} تومان", "order", order.pk.hex)] for order in orders]
    await message.answer("سفارش‌های من" if rows else "در این صفحه سفارشی ندارید.", reply_markup=keyboard(footer(
        *rows, *pagination("orders", page, more),
    )))


def order_invoice(order):
    return {
        "items": [{
            key: getattr(line, key) for key in ("variant_code", "name", "title", "quantity", "unit_price")
        } for line in order.lines.all()],
        **{key: getattr(order, key) for key in (
            "items_total", "delivery", "shipment_count", "free_shipments",
            "shipping_cost", "payment_method", "installment_rate", "installment_fee", "total",
        )},
    }


async def show_order(message, user_id, token):
    from tooba.cancellations.policy import current
    from tooba.cancellations.telegram import cancellation_button
    from tooba.payments.telegram import payments_button

    order = await db(catalog.order_details, user_id, UUID(hex=token))
    if not order:
        raise ShopError("سفارشی با این شناسه یافت نشد.")
    case = await db(current, order)
    status = case.get_status_display() if case else order.get_status_display()
    await message.answer(f"سفارش {order.reference}\n{status}\n\n{invoice_text(order_invoice(order))}",
                         reply_markup=keyboard(footer(
                             [payments_button(order.pk), button("پیگیری تولید و ارسال", "tracking", order.pk.hex)],
                             [cancellation_button(order.pk)],
                             [button("فهرست سفارش‌ها", "orders", 0)],
                         )))


async def text_input(message: Message):
    from tooba.guidance.service import submit_budget_if_waiting
    from tooba.guidance.telegram import show_guide

    try:
        user_id = message.from_user.id
        guidance = await db(submit_budget_if_waiting, user_id, message.text)
        if guidance is not None:
            await show_guide(message, guidance)
            return
        step = await db(checkout.submit_text, user_id, message.text)
        if step == "results":
            await show_results(message, user_id, 0)
        elif step == "cart":
            await show_cart(message, user_id, "سبد خرید به‌روز شد.")
        else:
            await prompt(message, step)
    except ShopError as error:
        await message.answer(str(error), reply_markup=keyboard(footer()))


async def navigate(message, user_id, action, *args):
    if action == "home":
        await db(checkout.reset, user_id)
        await message.answer("منوی طوبی وود", reply_markup=await menu())
    elif action == "categories":
        await db(checkout.reset, user_id)
        await show_categories(message, *args)
    elif action == "category":
        await show_category(message, *args)
    elif action == "product":
        await show_product(message, *args)
    elif action == "variant":
        await show_variant(message, *args)
    elif action == "photo":
        await show_gallery(message, *args)
    elif action in ("description", "care"):
        product, _, _, _ = await db(catalog.product_card, args[0], 0)
        if not product:
            raise ShopError("این محصول دیگر در کاتالوگ فعال نیست.")
        text = getattr(product, action)
        await message.answer(text or "هنوز متنی ثبت نشده است.", reply_markup=keyboard(footer(
            [button("بازگشت به محصول", "product", product.pk, 0)],
        )))
    elif action == "search":
        await db(checkout.begin_search, user_id)
        await message.answer("نام، کد محصول، کد تنوع یا نام دسته را بنویسید.", reply_markup=keyboard(footer()))
    elif action == "results":
        await show_results(message, user_id, *args)
    elif action in ("add", "remove"):
        await db(checkout.change_cart, user_id, args[0], action)
        await show_cart(message, user_id, "سبد خرید به‌روز شد.")
    elif action in ("quantity", "edit"):
        await db(checkout.ask_quantity, user_id, args[0], "set" if action == "edit" else "add")
        await prompt(message, "quantity")
    elif action == "cart":
        await db(checkout.reset, user_id)
        await show_cart(message, user_id)
    elif action == "checkout":
        await db(checkout.begin_checkout, user_id)
        await prompt(message, "name")
    elif action == "skip":
        await prompt(message, await db(checkout.skip_postcode, user_id))
    elif action == "delivery":
        await db(checkout.select_delivery, user_id, args[0])
        await prompt(message, "payment")
    elif action == "payment":
        await show_quote(message, await db(checkout.select_payment, user_id, args[0]))
    elif action == "confirm":
        order, refreshed = await db(checkout.confirm_order, user_id, args[0])
        if refreshed:
            await show_quote(message, refreshed, changed=True)
        else:
            from tooba.payments.telegram import payments_button

            await message.answer(
                f"سفارش {order.reference} ثبت شد.\nمبلغ نهایی: {amount(order.total)} تومان\nوضعیت: {order.get_status_display()}",
                reply_markup=keyboard(footer([button("مشاهدهٔ صورتحساب", "order", order.pk.hex)], [payments_button(order.pk)])),
            )
    elif action == "orders":
        await show_orders(message, user_id, *args)
    elif action == "order":
        await show_order(message, user_id, args[0])
    elif action == "tracking":
        from tooba.fulfillment.service import customer_tracking

        text = await db(customer_tracking, user_id, UUID(hex=args[0]))
        await message.answer(text, reply_markup=keyboard(footer([button("بازگشت به صورتحساب", "order", args[0])])))


NO_ARGS = {"home", "search", "cart", "checkout", "skip"}
NUMERIC_ARGS = {
    "categories": 1, "category": 2, "product": 2, "variant": 1, "photo": 2,
    "description": 1, "care": 1, "results": 1, "add": 1, "remove": 1,
    "quantity": 1, "edit": 1, "orders": 1,
}


def callback_parts(data):
    _, action, *parts = data.split(":")
    if action in NO_ARGS and not parts:
        return action, []
    if action in NUMERIC_ARGS and len(parts) == NUMERIC_ARGS[action]:
        if all(re.fullmatch(r"[0-9]{1,18}", part) for part in parts):
            return action, [int(part) for part in parts]
    if len(parts) == 1:
        value = parts[0]
        if (action in ("confirm", "order", "tracking") and re.fullmatch(r"[0-9a-f]{32}", value)
                or action == "payment" and value in PaymentMethod.values
                or action == "delivery" and value in Delivery.values):
            return action, parts
    raise ShopError("این دکمه معتبر نیست. از منوی اصلی شروع کنید.")


async def callback(query: CallbackQuery):
    await query.answer()
    if not isinstance(query.message, Message):
        return
    try:
        action, args = callback_parts(query.data)
        await navigate(query.message, query.from_user.id, action, *args)
    except ShopError as error:
        await query.message.answer(str(error), reply_markup=keyboard(footer([button("سبد خرید", "cart")])))


def create_shop_router():
    from tooba.cancellations.telegram import register as register_cancellations
    from tooba.guidance.telegram import register as register_guidance
    from tooba.payments.telegram import register

    router = Router()
    router.message.filter(F.chat.type == "private", F.from_user)
    router.callback_query.filter(F.message.chat.type == "private")
    router.message.register(start, CommandStart())
    router.message.register(cancel, Command("cancel"))
    register(router)
    register_cancellations(router)
    register_guidance(router)
    router.message.register(text_input, F.text)
    router.callback_query.register(callback, F.data.startswith("shop:"))
    return router
