from datetime import datetime, time, timezone as utc_timezone
from decimal import Decimal
from io import BytesIO
from itertools import count
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import jdatetime
from aiogram import Bot
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import SendMessage
from aiogram.types import CallbackQuery, Chat, Message, PhotoSize, Update, User as TelegramUser
from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from PIL import Image

from tooba.bot import create_dispatcher
from tooba.catalog.models import Category, Product, Variant
from tooba.shop import checkout
from tooba.shop.models import Order, PaymentMethod, SalesSettings

from . import notices, service
from .models import Installment, LedgerEntry, PaymentDestination, PaymentNotice, Receipt


def png(shade):
    stream = BytesIO()
    Image.new("RGB", (4, 4), (shade, 0, 0)).save(stream, "PNG")
    return stream.getvalue()


class PaymentTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = get_user_model().objects.create_superuser("pay_owner")
        cls.operator = get_user_model().objects.create_user("pay_operator", is_staff=True)
        cls.customer = get_user_model().objects.create_user("pay_customer")
        PaymentDestination.objects.create(pk=1, card_number="0000000000000000", account_name="حساب آزمایشی")

    def order(self, method=PaymentMethod.FULL, total=1000, telegram_id=100):
        order = Order.objects.create(
            telegram_id=telegram_id, channel=Order.Channel.TELEGRAM, customer_name="مشتری",
            phone="09123456789", province="تهران", city="تهران", address="خیابان نمونه",
            payment_method=method, delivery="together", shipment_count=1, free_shipments=0,
            shipping_tariff=200, shipping_cost=200, items_total=max(1, total - 200),
            installment_rate=Decimal("0"), installment_fee=0, total=total,
        )
        service.create_plan(order)
        return order

    def send(self, order, message_id=1, key=None, shade=None):
        payment = service.begin_receipt(order.telegram_id, order.pk)
        target = service.receipt_target(order.telegram_id)
        self.assertEqual(target["expected"], payment.next_row.remaining)
        self.assertTrue(service.save_receipt(
            order.telegram_id, target, message_id, key or f"file-{order.telegram_id}-{message_id}",
            png(message_id if shade is None else shade),
        ))
        return Receipt.objects.get(source_message=f"telegram:{order.telegram_id}:{message_id}")

    def test_split_methods_and_rounding_at_final_installment(self):
        full = self.order(total=101)
        two = self.order(PaymentMethod.TWO_PARTS, total=101)
        three = self.order(PaymentMethod.INSTALLMENTS, total=101)
        for order, expected in [(full, [101]), (two, [50, 51]), (three, [33, 33, 35])]:
            installments = list(order.installments.all())
            self.assertEqual([item.amount for item in installments], expected)
            self.assertIsNotNone(installments[0].due_on)
            self.assertTrue(all(item.due_on is None for item in installments[1:]))

    def test_checkout_creates_payment_schedule_from_frozen_order_total(self):
        SalesSettings.objects.create(pk=1, shipping_tariff=200_000, installment_rate="10")
        category = Category.objects.create(name="دسته")
        product = Product.objects.create(code="TEST", name="دیس", category=category)
        variant = Variant.objects.create(product=product, code="TEST-V01", price=19_000_005, status="available")
        checkout.change_cart(100, variant.pk, "add")
        checkout.begin_checkout(100)
        for text in ("مشتری", "۰۹۱۲۳۴۵۶۷۸۹", "تهران", "تهران", "خیابان نمونه"):
            checkout.submit_text(100, text)
        checkout.skip_postcode(100)
        quote = checkout.select_payment(100, PaymentMethod.INSTALLMENTS)
        order, _ = checkout.confirm_order(100, quote["token"])
        SalesSettings.objects.update(shipping_tariff=1, installment_rate=50)
        self.assertEqual(order.total, 21_100_006)
        self.assertEqual(list(order.installments.values_list("amount", flat=True)), [7_033_335, 7_033_335, 7_033_336])

    def test_solar_due_dates_use_first_confirmed_date_with_tehran_timezone(self):
        order = self.order(PaymentMethod.INSTALLMENTS, 302)
        receipt = self.send(order)
        # 20:45 UTC on 30 Mordad is 00:15 on 31 Mordad in Tehran.
        previous_day = jdatetime.date(1405, 5, 30).togregorian()
        approved_at = datetime.combine(previous_day, time(20, 45), tzinfo=utc_timezone.utc)
        with patch("django.utils.timezone.now", return_value=approved_at):
            service.review(receipt.pk, self.operator, "approve")
        dates = list(order.installments.values_list("due_on", flat=True))
        self.assertEqual(service.jalali_display(dates[1]), "1405/06/31")
        self.assertEqual(service.jalali_display(dates[2]), "1405/07/30")
        non_leap = jdatetime.date(1402, 10, 30).togregorian()
        self.assertEqual(service.jalali_display(service.next_jalali_month(non_leap, 2)), "1402/12/29")

    def test_pending_receipt_does_not_count_then_rejection_allows_resubmission(self):
        order = self.order()
        first = self.send(order)
        self.assertEqual(service.summary(order).remaining, 1000)
        with self.assertRaisesMessage(checkout.ShopError, "در انتظار بررسی"):
            self.send(order, 2)
        with self.assertRaisesMessage(checkout.ShopError, "دلیل"):
            service.review(first.pk, self.operator, "reject")
        service.review(first.pk, self.operator, "reject", "مبلغ رسید واضح نیست")
        first.refresh_from_db()
        self.assertEqual(first.status, Receipt.Status.REJECTED)
        self.assertEqual(first.reviewed_by, self.operator)
        notice = PaymentNotice.objects.get()
        self.assertIn("مبلغ رسید واضح نیست", notice.text)
        again = self.send(order, 2)
        self.assertEqual(again.installment_id, first.installment_id)
        self.assertEqual(service.summary(order).remaining, 1000)

    def test_duplicate_approval_records_one_entry_and_one_notice(self):
        order = self.order()
        receipt = self.send(order)
        self.assertTrue(service.review(receipt.pk, self.operator, "approve"))
        self.assertFalse(service.review(receipt.pk, self.operator, "approve"))
        self.assertEqual((LedgerEntry.objects.count(), PaymentNotice.objects.count()), (1, 1))
        order.refresh_from_db()
        self.assertEqual((order.status, service.summary(order).remaining), (Order.Status.PAID, 0))

    def test_two_payments_preserve_remaining_balance(self):
        order = self.order(PaymentMethod.TWO_PARTS, 1001)
        service.review(self.send(order).pk, self.operator, "approve")
        order.refresh_from_db()
        self.assertEqual((order.status, service.summary(order).remaining), (Order.Status.PARTIALLY_PAID, 501))
        final = self.send(order, 2)
        self.assertEqual((final.installment.number, final.expected_amount), (2, 501))
        service.review(final.pk, self.operator, "approve")
        self.assertEqual(service.summary(order).remaining, 0)

    def test_owner_only_partial_and_surplus_are_reconciled(self):
        order = self.order(PaymentMethod.TWO_PARTS, 1000)
        pending = self.send(order)
        with self.assertRaisesMessage(checkout.ShopError, "دسترسی"):
            service.review(pending.pk, self.operator, "adjust", "کمتر", actual=300)
        service.review(pending.pk, self.owner, "adjust", "۳۰۰ تومان دریافت شده", actual=300)
        summary = service.summary(order)
        self.assertEqual((summary.next_row.installment.number, summary.next_row.remaining, summary.remaining), (1, 200, 700))
        next_receipt = self.send(order, 2)
        service.review(next_receipt.pk, self.owner, "adjust", "بیش از نیاز واریز شده", actual=750)
        summary = service.summary(order)
        self.assertEqual((summary.remaining, summary.paid, summary.excess), (0, 1050, 50))
        self.assertIsNone(summary.next_row)

    def test_owner_correction_appends_reversal_and_reopens_installment(self):
        order = self.order(PaymentMethod.INSTALLMENTS, 1000)
        receipt = self.send(order)
        service.review(receipt.pk, self.operator, "approve")
        self.assertIsNotNone(order.installments.get(number=2).due_on)
        with self.assertRaisesMessage(checkout.ShopError, "دسترسی"):
            service.reverse_approval(receipt.pk, self.operator, "اشتباه")
        self.assertTrue(service.reverse_approval(receipt.pk, self.owner, "تراکنش قبلاً تطبیق داده شده بود"))
        self.assertFalse(service.reverse_approval(receipt.pk, self.owner, "تکرار"))
        self.assertEqual(list(receipt.entries.values_list("kind", "amount")), [("credit", 333), ("reversal", 333)])
        self.assertEqual(service.summary(order).remaining, 1000)
        self.assertIsNone(order.installments.get(number=2).due_on)
        self.assertEqual(self.send(order, 2).installment.number, 1)

    def test_identical_receipt_cannot_be_reused_for_another_order(self):
        first = self.order()
        second = self.order(telegram_id=200)
        receipt = self.send(first)
        service.review(receipt.pk, self.operator, "approve")
        service.begin_receipt(200, second.pk)
        target = service.receipt_target(200)
        for key, content in [(receipt.telegram_file_key, png(2)), ("distinct-file-id", png(1))]:
            with self.assertRaisesMessage(checkout.ShopError, "قبلاً"):
                service.save_receipt(200, target, 1, key, content)
        self.assertFalse(second.installments.get().receipts.exists())

    def test_duplicate_telegram_message_and_unreadable_file(self):
        order = self.order()
        service.begin_receipt(100, order.pk)
        target = service.receipt_target(100)
        with self.assertRaisesMessage(checkout.ShopError, "معتبر نیست"):
            service.save_receipt(100, target, 1, "file-a", b"not an image")
        self.assertTrue(service.save_receipt(100, target, 1, "file-a", png(1)))
        self.assertFalse(service.save_receipt(100, target, 1, "file-a", png(1)))
        self.assertEqual(Receipt.objects.count(), 1)

    def test_receipt_is_private_and_admin_can_use_review_form(self):
        order = self.order()
        receipt = self.send(order)
        request_url = reverse("receipt_review", args=[receipt.pk])
        image_url = reverse("receipt_image", args=[receipt.pk])
        with self.assertRaisesMessage(checkout.ShopError, "پیدا نشد"):
            service.customer_receipt(200, receipt.pk)
        with self.assertRaisesMessage(checkout.ShopError, "پیدا نشد"):
            service.begin_receipt(200, order.pk)
        self.assertEqual(service.customer_receipt(100, receipt.pk)[0], png(1))
        client = Client()
        client.force_login(self.customer)
        self.assertEqual(client.get(image_url).status_code, 302)
        self.assertEqual(client.post(request_url, {"action": "approve"}).status_code, 302)
        client.force_login(self.operator)
        response = client.get(image_url)
        self.assertEqual(b"".join(response.streaming_content), png(1))
        response.close()
        self.assertContains(client.get(request_url), "تأیید دریافت مبلغ")
        self.assertContains(client.post(request_url, {"action": "adjust", "amount": "400", "note": "تلاش"}), "دسترسی ندارید")
        self.assertRedirects(client.post(request_url, {"action": "approve"}), request_url)
        self.assertContains(client.get(request_url), "تأییدشده")

    def test_only_owner_can_change_destination_card_and_operators_can_find_receipts(self):
        order = self.order()
        receipt = self.send(order)
        client = Client()
        client.force_login(self.operator)
        url = reverse("catalog_admin:payments_paymentdestination_change", args=[1])
        self.assertEqual(client.get(url).status_code, 403)
        change = {"card_number": "۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۶", "account_name": "نام آزمایشی"}
        self.assertEqual(client.post(url, change).status_code, 403)
        search_url = reverse("catalog_admin:payments_receipt_changelist")
        self.assertContains(client.get(search_url, {"q": order.reference}), reverse("receipt_review", args=[receipt.pk]))
        order_url = reverse("catalog_admin:shop_order_change", args=[order.pk])
        self.assertContains(client.get(order_url), f"{search_url}?q={order.reference}")
        client.force_login(self.owner)
        self.assertEqual(client.post(url, change).status_code, 302)
        self.assertEqual(PaymentDestination.objects.get().card_number, "1234567890123456")

    def test_notification_worker_retries_a_network_error_then_marks_sent(self):
        order = self.order()
        receipt = self.send(order)
        service.review(receipt.pk, self.operator, "reject", "تصویر ناقص")
        method = SendMessage(chat_id=100, text="test")

        async def deliver_once(bot, error=None):
            with patch.object(Bot, "send_message", new_callable=AsyncMock, side_effect=error) as send:
                await notices.deliver_next(bot)
                if not error:
                    self.assertIn("تصویر ناقص", send.await_args.args[1])

        @async_to_sync
        async def deliver(error=None):
            async with Bot(token="123456:offline-notification-test") as bot:
                await deliver_once(bot, error)

        deliver(TelegramNetworkError(method=method, message="simulated outage"))
        notice = PaymentNotice.objects.get()
        self.assertIsNone(notice.sent_at)
        PaymentNotice.objects.update(available_at=notice.available_at.replace(year=2000))
        deliver()
        notice.refresh_from_db()
        self.assertEqual(notice.attempts, 2)
        self.assertIsNotNone(notice.sent_at)

    def test_backfill_existing_order_does_not_overwrite_existing_plan(self):
        from importlib import import_module

        from django.apps import apps
        from django.db import connection

        backfill = import_module("tooba.payments.migrations.0002_backfill_installments").backfill_installments
        legacy = self.order(PaymentMethod.TWO_PARTS, 101)
        original = self.order()
        original_pk = original.installments.get().pk
        legacy.installments.all().delete()
        editor = SimpleNamespace(connection=connection)
        backfill(apps, editor)
        backfill(apps, editor)
        self.assertEqual(list(legacy.installments.values_list("amount", flat=True)), [50, 51])
        self.assertTrue(Installment.objects.filter(pk=original_pk).exists())

    def test_telegram_payment_page_and_receipt_upload_with_simulated_bot(self):
        order = self.order()
        self._run_telegram_payment(order.pk)
        self.assertEqual(Receipt.objects.get().status, Receipt.Status.PENDING)

    @async_to_sync
    async def _run_telegram_payment(self, order_id):
        dispatcher = create_dispatcher()
        updates = count(1)
        chat = Chat(id=100, type="private")
        user = TelegramUser(id=100, is_bot=False, first_name="Test")

        def message(photo=None):
            return Message(message_id=next(updates), date=datetime.now(utc_timezone.utc),
                           chat=chat, from_user=user, photo=photo)

        async def mock_download(file, destination, timeout):
            destination.write(png(1))
            return destination

        async with Bot(token="123456:offline-payment-test") as bot:
            with patch.object(Bot, "__call__", new_callable=AsyncMock) as send, patch.object(Bot, "download", side_effect=mock_download):
                async def tap(data):
                    event = CallbackQuery(id=str(next(updates)), from_user=user, chat_instance="1",
                                          message=message(), data=data)
                    await dispatcher.feed_update(bot, Update(update_id=next(updates), callback_query=event))

                def last_text():
                    return [item.args[0].text for item in send.await_args_list if isinstance(item.args[0], SendMessage)][-1]

                for action in ("order", "send"):
                    await tap(f"pay:{action}:{order_id.hex}")
                    self.assertIn("کارت مقصد", last_text())
                incoming = message(photo=[PhotoSize(file_id="pic", file_unique_id="pic-unique", width=4, height=4)])
                await dispatcher.feed_update(bot, Update(update_id=next(updates), message=incoming))
                self.assertIn("در انتظار بررسی", last_text())
