import re
from io import BytesIO
from uuid import UUID

from aiogram import F
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError, TelegramRetryAfter, TelegramServerError
from aiogram.types import BufferedInputFile, CallbackQuery, InlineKeyboardButton, Message
from asgiref.sync import sync_to_async

from tooba.shop.checkout import ShopError
from tooba.shop.telegram import amount, footer, keyboard

from . import service
from .models import Receipt


def payments_button(order_id):
    return InlineKeyboardButton(text="پرداخت‌ها و ارسال رسید", callback_data=f"pay:order:{order_id.hex}")


def _pay_button(text, action, token):
    return InlineKeyboardButton(text=text, callback_data=f"pay:{action}:{token}")


def _payment_text(result):
    text = [f"پرداخت‌های سفارش {result.order.reference}", f"ماندهٔ قابل پرداخت: {amount(result.remaining)} تومان"]
    if result.cancelled:
        text.extend(["سفارش لغو شده است.", f"پرداخت تأییدشده: {amount(result.paid)} تومان",
                     f"استرداد ثبت‌شده: {amount(result.refunded)} تومان",
                     f"خالص وجه دریافتی: {amount(result.net_paid)} تومان"])
        return "\n".join(text)
    if result.paused:
        text.append("ارسال رسید تازه تا بررسی درخواست لغو متوقف است.")
    if result.excess:
        text.append(f"بستانکاری ثبت‌شده: {amount(result.excess)} تومان")
    for row in result.rows:
        installment = row.installment
        due = service.jalali_display(installment.due_on).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")) if installment.due_on else ""
        label = f"نوبت {amount(installment.number)} · مبلغ {amount(installment.amount)} تومان"
        if due:
            label += f" · سررسید {due}"
        elif installment.number == 2 and result.order.payment_method == "two_parts":
            label += " · پیش از ارسال"
        else:
            label += " · در انتظار تأیید قسط اول"
        text.append(label)
        text.append(f"ماندهٔ نوبت: {amount(row.remaining)} تومان")
        if row.receipt:
            text.append(f"آخرین رسید: {row.receipt.get_status_display()}")
            if row.receipt.status == Receipt.Status.REJECTED:
                text.append(f"دلیل: {row.receipt.review_note}")
            if row.reversal_note:
                text.append(f"دلیل اصلاح: {row.reversal_note}")
    return "\n".join(text)


def _card_text(result):
    card = result.destination.card_number
    grouped = " ".join(card[index:index + 4] for index in range(0, len(card), 4))
    return f"کارت مقصد: {grouped}\nنام صاحب حساب: {result.destination.account_name}"


async def payment_callback(query: CallbackQuery):
    await query.answer()
    if not isinstance(query.message, Message):
        return
    user_id = query.from_user.id
    try:
        parsed = re.fullmatch(r"pay:(order|send):([0-9a-f]{32})|pay:(receipt):([0-9]{1,18})", query.data)
        if not parsed:
            raise ShopError("این دکمه پرداخت معتبر نیست.")
        if parsed[3]:
            image, mime = await sync_to_async(service.customer_receipt)(user_id, int(parsed[4]))
            suffix = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[mime]
            await query.message.answer_document(BufferedInputFile(image, filename=f"receipt.{suffix}"))
            return
        order_id = UUID(hex=parsed[2])
        if parsed[1] == "send":
            result = await sync_to_async(service.begin_receipt)(user_id, order_id)
            row = result.next_row
            await query.message.answer(
                f"نوبت {amount(row.installment.number)} · مانده {amount(row.remaining)} تومان\n{_card_text(result)}\n\n"
                "پس از واریز، عکس رسید را همین‌جا بفرستید. اگر قبلاً واریز کرده‌اید، فقط رسید را بفرستید.\n"
                "فرمت عکس: JPEG، PNG یا WebP، حداکثر ۵ مگابایت.",
                reply_markup=keyboard(footer([payments_button(order_id)])),
            )
            return
        result = await sync_to_async(service.customer_summary)(user_id, order_id)
        rows = []
        text = _payment_text(result)
        if result.next_row and not result.pending and not result.paused:
            if result.destination:
                rows.append([_pay_button("ارسال عکس رسید نوبت جاری", "send", order_id.hex)])
                text += f"\n\n{_card_text(result)}"
            else:
                text += "\n\nکارت مقصد هنوز توسط فروشگاه تنظیم نشده است."
        for row in result.rows:
            if row.receipt:
                rows.append([_pay_button(f"مشاهدهٔ رسید نوبت {amount(row.installment.number)}", "receipt", row.receipt.pk)])
        await query.message.answer(text, reply_markup=keyboard(footer(*rows)))
    except ShopError as error:
        await query.message.answer(str(error), reply_markup=keyboard(footer()))


class ReceiptBuffer(BytesIO):
    def write(self, chunk):
        if self.tell() + len(chunk) > service.MAX_RECEIPT_BYTES:
            raise ShopError("حجم رسید از ۵ مگابایت بیشتر است.")
        return super().write(chunk)


async def receipt_message(message: Message):
    user_id = message.from_user.id
    try:
        target = await sync_to_async(service.receipt_target)(user_id)
        if not target:
            raise ShopError("ابتدا در سفارش خود، «پرداخت‌ها و ارسال رسید» را باز کنید و نوبت جاری را انتخاب کنید.")
        file = message.photo[-1] if message.photo else message.document
        if file.file_size and file.file_size > service.MAX_RECEIPT_BYTES:
            raise ShopError("حجم رسید از ۵ مگابایت بیشتر است.")
        with ReceiptBuffer() as stream:
            await message.bot.download(file, destination=stream, timeout=20)
            added = await sync_to_async(service.save_receipt)(
                user_id, target, message.message_id, file.file_unique_id, stream.getvalue(),
            )
        text = "رسید ثبت شد و در انتظار بررسی است." if added else "این رسید قبلاً ثبت شده است."
        await message.answer(text, reply_markup=keyboard(footer([payments_button(UUID(target["order_id"]))])))
    except ShopError as error:
        await message.answer(str(error), reply_markup=keyboard(footer()))
    except (TelegramNetworkError, TelegramServerError, TelegramBadRequest, TelegramRetryAfter, TimeoutError):
        await message.answer("دریافت فایل از تلگرام انجام نشد. دوباره همان عکس را بفرستید.")


def register(router):
    router.callback_query.register(payment_callback, F.data.startswith("pay:"))
    router.message.register(receipt_message, F.photo | F.document)
