import re
from uuid import UUID

from aiogram import F
from aiogram.types import BufferedInputFile, CallbackQuery, InlineKeyboardButton, Message
from asgiref.sync import sync_to_async

from tooba.shop.checkout import ShopError
from tooba.shop.telegram import amount, button, footer, keyboard

from . import service
from .models import Cancellation


def cancellation_button(order_id):
    return InlineKeyboardButton(text="لغو و استرداد", callback_data=f"cancel:order:{order_id.hex}")


def _action(text, action, identifier):
    return InlineKeyboardButton(text=text, callback_data=f"cancel:{action}:{identifier.hex}")


def _basis_text(basis):
    return "\n".join([
        f"مبنای جریمه: {service.RATE_LABELS[basis['rate']]}",
        f"کل صورتحساب: {amount(basis['total'])} تومان",
        f"پرداخت تأییدشده: {amount(basis['paid'])} تومان",
        f"جریمه ({amount(basis['rate'])}٪ کل صورتحساب): {amount(basis['penalty'])} تومان",
        f"مبلغ استرداد: {amount(basis['refund'])} تومان",
    ])


async def _support_row():
    url = await sync_to_async(service.support_url)()
    return [[InlineKeyboardButton(text="ارتباط با پشتیبانی", url=url)]] if url else []


async def show_quote(message, quote, *, refreshed=False):
    heading = "مبنای محاسبه تغییر کرده است. پیش‌نمایش تازه را بررسی کنید." if refreshed else "پیش‌نمایش لغو کل سفارش"
    await message.answer(
        f"{heading}\n\n{_basis_text(quote.basis)}\n\n"
        "پس از ثبت، تولید و ارسال تا تصمیم فروشگاه متوقف می‌شود. رسیدهای قبلاً ارسال‌شده در مبلغ نهایی لحاظ می‌شوند.",
        reply_markup=keyboard(footer(
            [_action("ثبت درخواست لغو", "confirm", quote.pk)],
            [button("بازگشت به سفارش", "order", quote.order_id.hex)],
        )),
    )


async def show_case(message, case, basis, sent=False):
    rows = []
    if case.status == Cancellation.Status.REJECTED and not sent:
        rows.append([_action("درخواست تازهٔ لغو", "preview", case.order_id)])
    if case.status == Cancellation.Status.COMPLETED and basis["refund"]:
        rows.append([_action("مشاهدهٔ رسید استرداد", "refund", case.pk)])
    text = f"{case.get_status_display()}\n\n{_basis_text(basis)}"
    if case.status == Cancellation.Status.REJECTED:
        text += f"\nدلیل رد: {case.review_note}"
    if case.status == Cancellation.Status.PENDING:
        text += "\nمحاسبهٔ نهایی پس از بررسی پرداخت‌ها انجام می‌شود."
    if sent and case.status == Cancellation.Status.REJECTED:
        text += "\nارسال ثبت شده است. پیگیری از طریق پشتیبانی انجام می‌شود."
    await message.answer(text, reply_markup=keyboard(footer(
        *rows, *await _support_row(), [button("بازگشت به سفارش", "order", case.order_id.hex)],
    )))


async def handler(query: CallbackQuery):
    await query.answer()
    if not isinstance(query.message, Message):
        return
    user_id = query.from_user.id
    message = query.message
    try:
        parsed = re.fullmatch(r"cancel:(order|preview|confirm|refund):([0-9a-f]{32})", query.data)
        if not parsed:
            raise ShopError("این دکمه معتبر نیست.")
        action, identifier = parsed[1], UUID(hex=parsed[2])
        if action == "refund":
            image, mime = await sync_to_async(service.customer_refund)(user_id, identifier)
            suffix = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[mime]
            await message.answer_document(BufferedInputFile(image, filename=f"refund.{suffix}"))
        elif action == "order":
            case, basis, sent = await sync_to_async(service.customer_case)(user_id, identifier)
            if case:
                await show_case(message, case, basis, sent)
            elif sent:
                await message.answer("حداقل یک مرسوله ارسال شده است. برای پیگیری با پشتیبانی تماس بگیرید.",
                                     reply_markup=keyboard(footer(*await _support_row())))
            else:
                await message.answer("لغو برای کل سفارش است.", reply_markup=keyboard(footer(
                    [_action("محاسبه مبلغ استرداد", "preview", identifier)],
                )))
        else:
            method = service.preview if action == "preview" else service.request_cancellation
            case, quote = await sync_to_async(method)(user_id, identifier)
            if quote:
                await show_quote(message, quote, refreshed=action == "confirm")
            else:
                basis = await sync_to_async(service.case_basis)(case)
                await show_case(message, case, basis)
    except ShopError as error:
        await message.answer(str(error), reply_markup=keyboard(footer(*await _support_row())))


def register(router):
    router.callback_query.register(handler, F.data.startswith("cancel:"))
