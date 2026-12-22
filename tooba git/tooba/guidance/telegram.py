import re

from aiogram import F
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import BufferedInputFile, CallbackQuery, InlineKeyboardButton, Message

from tooba.cancellations.service import support_url
from tooba.shop.checkout import ShopError
from tooba.shop.telegram import FA_DIGITS, amount, button, db, footer, keyboard, one_line

from . import service
from .models import GuideQuestion

PAGE_SIZE = 8


def guidance_button(label, action, *parts):
    return InlineKeyboardButton(text=label, callback_data="guide:" + ":".join(map(str, (action, *parts))))


def support_button(url=None):
    return (
        InlineKeyboardButton(text="پشتیبانی", url=url)
        if url else guidance_button("پشتیبانی", "support")
    )


def page_buttons(action, page, more, *prefix):
    row = []
    if page:
        row.append(guidance_button("قبلی", action, *prefix, page - 1))
    if more:
        row.append(guidance_button("بعدی", action, *prefix, page + 1))
    return [row] if row else []


async def show_guide(message, state, page=0):
    token = state["token"]
    rows = []
    if "results" in state:
        if state["results"]:
            text = [f"پیشنهادهای مشاور تا سقف {amount(state['budget'])} تومان برای هر کالا"]
            for result in state["results"]:
                variant = result.variant
                label = one_line(f"{variant.product.name} {variant.title}", 60)
                reasons = "، ".join(f"{key}: {one_line(value, 120)}" for key, value in result.reasons)
                text.append(f"{label} · {variant.code}\n{amount(variant.price)} تومان · {variant.get_status_display()}"
                            + (f"\nمطابق پاسخ شما: {reasons}" if reasons else "\nدر محدودهٔ بودجهٔ شما"))
                rows.append([button(f"مشاهدهٔ {variant.code}", "variant", variant.pk)])
            body = "\n\n".join(text)
        else:
            body = "محصولی مطابق سقف بودجه و پاسخ‌های شما پیدا نشد."
            rows.append([support_button(await db(support_url))])
        rows.append([guidance_button("اصلاح آخرین پاسخ", "back", token),
                     guidance_button("شروع دوباره", "start")])
    else:
        body = f"سؤال {amount(state['index'] + 1)} از {amount(state['total'])}\n{state['prompt']}"
        options = state["options"]
        offset = page * PAGE_SIZE
        for pk, label, budget in options[offset:offset + PAGE_SIZE]:
            display = f"{label} · {amount(budget)} تومان" if budget else label
            rows.append([guidance_button(display, "answer", token, pk)])
        rows.extend(page_buttons("page", page, offset + PAGE_SIZE < len(options), token))
        if state["kind"] == GuideQuestion.Kind.BUDGET:
            rows.append([guidance_button("وارد کردن مبلغ دلخواه به تومان", "budget", token)])
        else:
            rows.append([guidance_button("فرقی ندارد", "skip", token)])
        if state["index"]:
            rows.append([guidance_button("برگشت به سؤال قبل", "back", token)])
    await message.answer(body, reply_markup=keyboard(footer(*rows)))


async def show_comparison(message, variants):
    text = ["مقایسهٔ محصولات"]
    rows = []
    if len(variants) < 2:
        text.append("برای مقایسه، از کارت محصولات دست‌کم دو گزینه اضافه کنید.")
    for variant in variants:
        label = one_line(f"{variant.product.name} {variant.title}", 95)
        if len(variants) >= 2:
            dims = service.comparison_dimensions(variant.dimensions).translate(FA_DIGITS)
            text.append(
                f"{label} · {variant.code}\nقیمت: {amount(variant.price)} تومان · وضعیت: {variant.get_status_display()}"
                f"\nابعاد: {dims}\nجنس: {variant.material or 'ثبت نشده'}"
                f"\nکاربرد: {variant.usage or 'ثبت نشده'}\nسبک: {variant.style or 'ثبت نشده'}"
            )
        else:
            text.append(f"{label} · {variant.code}")
        rows.append([button(f"مشاهدهٔ {variant.code}", "variant", variant.pk),
                     guidance_button(f"حذف {variant.code}", "drop", variant.pk)])
    rows.append([button("دسته‌های محصولات", "categories", 0), button("جست‌وجو", "search")])
    await message.answer("\n\n".join(text), reply_markup=keyboard(footer(*rows)))


async def show_complements(message, product_id, page):
    rows, more = await db(service.complements, product_id, page)
    body = ["محصولات مکمل پیشنهادی فروشگاه"] if rows else ["در این صفحه محصول مکمل قابل سفارش نیست."]
    choices = []
    for item in rows:
        text = f"{one_line(item.target.name, 100)} · {item.target.code} · از {amount(item.min_price)} تومان"
        if item.explanation:
            text += f"\n{item.explanation}"
        body.append(text)
        choices.append([button(f"مشاهدهٔ {item.target.code}", "product", item.target_id, 0)])
    await message.answer("\n\n".join(body), reply_markup=keyboard(footer(
        *choices, *page_buttons("complement", page, more, product_id),
        [button("بازگشت به محصول", "product", product_id, 0)],
    )))


async def show_articles(message, page):
    articles, more = await db(service.care_articles, page)
    await message.answer("آموزش نگهداری ظروف چوبی" if articles else "در این صفحه آموزشی منتشر نشده است.",
                         reply_markup=keyboard(footer(
                             *[[guidance_button(a.title, "article", a.pk)] for a in articles],
                             *page_buttons("care", page, more),
                         )))


async def show_article(message, article_id):
    article, payload = await db(service.care_article, article_id)
    if payload:
        try:
            await message.answer_photo(BufferedInputFile(payload[0], filename=payload[1]), caption=article.title)
        except TelegramBadRequest:
            pass
    await message.answer(f"{article.title}\n\n{article.body}", reply_markup=keyboard(footer(
        [guidance_button("فهرست آموزش‌ها", "care", 0)],
    )))


def parse(data):
    _, action, *parts = data.split(":")
    if action in ("start", "compare", "support") and not parts:
        return action, []
    numbers = {"add": 1, "drop": 1, "complement": 2, "care": 1, "article": 1}
    if action in numbers and len(parts) == numbers[action] and all(re.fullmatch(r"[0-9]{1,18}", value) for value in parts):
        return action, list(map(int, parts))
    expected = {"answer": 2, "skip": 1, "back": 1, "budget": 1, "page": 2}
    if action in expected and len(parts) == expected[action] and re.fullmatch(r"[0-9a-f]{16}", parts[0]):
        if len(parts) == 1:
            return action, parts
        if re.fullmatch(r"[0-9]{1,18}", parts[1]):
            return action, [parts[0], int(parts[1])]
    raise ShopError("این دکمه معتبر نیست.")


async def callback(query: CallbackQuery):
    await query.answer()
    if not isinstance(query.message, Message):
        return
    message, user_id = query.message, query.from_user.id
    try:
        action, args = parse(query.data)
        if action == "start":
            await show_guide(message, await db(service.start_guide, user_id))
        elif action in ("answer", "skip"):
            await show_guide(message, await db(service.answer_guide, user_id, *args))
        elif action == "back":
            await show_guide(message, await db(service.go_back, user_id, *args))
        elif action == "page":
            await show_guide(message, await db(service.guide_page, user_id, args[0]), page=args[1])
        elif action == "budget":
            await db(service.ask_budget, user_id, args[0])
            await message.answer("سقف بودجه برای هر کالا را به تومان بنویسید، مانند ۲٬۵۰۰٬۰۰۰.",
                                 reply_markup=keyboard(footer([
                                     guidance_button("گزینه‌های بودجه", "page", args[0], 0),
                                 ])))
        elif action in ("add", "drop"):
            items = await db(service.change_comparison, user_id, "remove" if action == "drop" else "add", args[0])
            await show_comparison(message, items)
        elif action == "compare":
            await show_comparison(message, await db(service.comparison, user_id))
        elif action == "complement":
            await show_complements(message, *args)
        elif action == "care":
            await show_articles(message, *args)
        elif action == "article":
            await show_article(message, *args)
        elif action == "support":
            url = await db(support_url)
            if url:
                await message.answer("حساب پشتیبانی طوبی وود", reply_markup=keyboard(footer([support_button(url)])))
            else:
                await message.answer("حساب پشتیبانی هنوز تنظیم نشده است.", reply_markup=keyboard(footer()))
    except ShopError as error:
        rows = [[guidance_button("مشاور خرید", "start"), guidance_button("مقایسه", "compare")]]
        url = await db(support_url)
        if url:
            rows.append([support_button(url)])
        await message.answer(str(error), reply_markup=keyboard(footer(*rows)))


def register(router):
    router.callback_query.register(callback, F.data.startswith("guide:"))
