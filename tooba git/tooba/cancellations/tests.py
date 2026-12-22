from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone as utc_timezone
from io import BytesIO
from itertools import count
from threading import Barrier
from unittest.mock import AsyncMock, patch

from aiogram import Bot
from aiogram.methods import SendMessage
from aiogram.types import CallbackQuery, Chat, Message, Update, User as TelegramUser
from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import OperationalError, close_old_connections
from django.test import Client, TestCase, TransactionTestCase
from django.urls import reverse
from PIL import Image

from tooba.bot import create_dispatcher
from tooba.catalog.models import Product, Category, Variant
from tooba.fulfillment import service as fulfillment
from tooba.fulfillment.models import Production, Shipment
from tooba.payments import service as payments
from tooba.payments.models import PaymentDestination, PaymentNotice, Receipt
from tooba.shop.checkout import ShopError
from tooba.shop.models import Delivery, Order, OrderLine, PaymentMethod

from . import service
from .models import Cancellation, CancellationQuote, Refund, SupportContact


def image(number):
    stream = BytesIO()
    Image.new("RGB", (4, 4), (number, 0, 0)).save(stream, "PNG")
    return stream.getvalue()


class Fixtures:
    @classmethod
    def records(cls):
        User = get_user_model()
        cls.owner = User.objects.create_superuser("refund_owner")
        cls.operator = User.objects.create_user("refund_operator", is_staff=True)
        cls.customer = User.objects.create_user("customer")
        PaymentDestination.objects.create(pk=1, card_number="0000000000000000", account_name="آزمایشی")
        category = Category.objects.create(name="محصولات")
        product = Product.objects.create(name="دیس", category=category, code="TEST")
        cls.stock = Variant.objects.create(product=product, code="TEST-V1", price=10_000_000, status="available")
        cls.made = Variant.objects.create(product=product, code="TEST-V2", price=10_000_000, status="make_to_order")

    def order(self, *, mode=PaymentMethod.FULL, production=False, split=False, telegram_id=101, total=10_000_000):
        order = Order.objects.create(
            telegram_id=telegram_id, channel=Order.Channel.TELEGRAM, customer_name="آزمایشی",
            province="تهران", city="تهران", address="نشانی آزمایشی", phone="09123456789",
            payment_method=mode, delivery=Delivery.SEPARATE if split else Delivery.TOGETHER,
            shipment_count=2 if split else 1, free_shipments=0, shipping_tariff=0, shipping_cost=0,
            items_total=total, installment_rate=0, installment_fee=0, total=total,
        )
        variants = [self.made, self.stock] if split else [self.made if production else self.stock]
        for variant in variants:
            group = OrderLine.Shipment.TOGETHER
            if split:
                group = OrderLine.Shipment.MADE if variant.pk == self.made.pk else OrderLine.Shipment.AVAILABLE
            OrderLine.objects.create(
                order=order, variant=variant, product_code="TEST", variant_code=variant.code, name="دیس",
                status_at_order=variant.status, shipment=group, quantity=1, unit_price=total // len(variants),
            )
        payments.create_plan(order)
        fulfillment.initialize(order)
        return order

    def pay(self, order, *, confirm=True):
        payments.begin_receipt(order.telegram_id, order.pk)
        number = Receipt.objects.count() + 1
        payments.save_receipt(order.telegram_id, payments.receipt_target(order.telegram_id), number, str(number), image(number))
        receipt = Receipt.objects.get(source_message=f"telegram:{order.telegram_id}:{number}")
        if confirm:
            payments.review(receipt.pk, self.operator, "approve")
        return receipt

    def request(self, order):
        _, quote = service.preview(order.telegram_id, order.pk)
        case, replacement = service.request_cancellation(order.telegram_id, quote.pk)
        self.assertIsNone(replacement)
        return case


class CancellationTests(Fixtures, TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.records()

    def test_full_refund_is_returned_exactly_once_and_preserves_original_receipt(self):
        order = self.order()
        payment_receipt = self.pay(order)
        case = self.request(order)
        self.assertEqual(case.requested_basis, {
            "total": 10_000_000, "paid": 10_000_000, "rate": 0, "penalty": 0, "refund": 10_000_000,
        })
        duplicate, _ = service.request_cancellation(101, case.pk)
        self.assertEqual(duplicate.pk, case.pk)
        self.assertEqual(order.cancellations.count(), 1)
        self.assertTrue(service.review(case.pk, self.operator, "approve"))
        self.assertFalse(service.review(case.pk, self.operator, "approve"))
        with self.assertRaisesMessage(ShopError, "مبلغ مصوب"):
            service.record_refund(case.pk, self.operator, 1, "BANK001", image(10))
        self.assertTrue(service.record_refund(case.pk, self.operator, 10_000_000, "BANK001", image(10)))
        self.assertFalse(service.record_refund(case.pk, self.operator, 10_000_000, "BANK001", image(10)))
        case.refresh_from_db()
        self.assertEqual(case.status, Cancellation.Status.COMPLETED)
        self.assertEqual(Refund.objects.count(), 1)
        self.assertEqual(payment_receipt.entries.count(), 1)
        ledger = payments.summary(order)
        self.assertEqual((ledger.paid, ledger.refunded, ledger.net_paid, ledger.remaining), (10_000_000, 10_000_000, 0, 0))
        self.assertIn("رسید در بخش لغو سفارش", PaymentNotice.objects.filter(order=order).last().text)

    def test_production_penalty_uses_entire_invoice_even_if_partly_paid(self):
        order = self.order(mode=PaymentMethod.TWO_PARTS, production=True)
        self.pay(order)
        fulfillment.advance_production(order.pk, self.operator, "start")
        case = self.request(order)
        self.assertEqual(case.requested_basis["rate"], 30)
        self.assertEqual(case.requested_basis["penalty"], 3_000_000)
        self.assertEqual(case.requested_basis["refund"], 2_000_000)
        with self.assertRaisesMessage(ShopError, "متوقف"):
            fulfillment.advance_production(order.pk, self.operator, "finish")

    def test_completed_production_before_ready_still_has_production_penalty(self):
        order = self.order(production=True)
        self.pay(order)
        fulfillment.advance_production(order.pk, self.operator, "start")
        fulfillment.advance_production(order.pk, self.operator, "finish")
        self.assertEqual(self.request(order).requested_basis["rate"], 30)

    def test_mixed_order_applies_highest_rate_and_zero_floor_after_reversal(self):
        order = self.order(mode=PaymentMethod.TWO_PARTS, split=True)
        self.pay(order)
        later = self.pay(order)
        fulfillment.advance_production(order.pk, self.operator, "start")
        stock = order.shipments.get(group=OrderLine.Shipment.AVAILABLE)
        fulfillment.advance_shipment(order.pk, self.operator, stock.pk, "ready")
        payments.reverse_approval(later.pk, self.owner, "اصلاح واریز")
        case = self.request(order)
        self.assertEqual((case.requested_basis["rate"], case.requested_basis["penalty"], case.requested_basis["refund"]),
                         (70, 7_000_000, 0))
        service.review(case.pk, self.operator, "approve")
        case.refresh_from_db()
        self.assertEqual(case.status, Cancellation.Status.COMPLETED)
        self.assertFalse(Refund.objects.exists())
        self.assertEqual(payments.summary(order).remaining, 0)

    def test_refund_rounds_half_up_to_whole_toman(self):
        order = self.order(total=105, production=True)
        self.pay(order)
        fulfillment.advance_production(order.pk, self.operator, "start")
        case = self.request(order)
        self.assertEqual((case.requested_basis["penalty"], case.requested_basis["refund"]), (32, 73))

    def test_ready_shipment_allows_70_percent_deduction_before_dispatch(self):
        order = self.order()
        self.pay(order)
        shipment = order.shipments.get()
        fulfillment.advance_shipment(order.pk, self.operator, shipment.pk, "ready")
        case = self.request(order)
        self.assertEqual((case.requested_basis["rate"], case.requested_basis["refund"]), (70, 3_000_000))
        with self.assertRaisesMessage(ShopError, "متوقف"):
            fulfillment.advance_shipment(order.pk, self.operator, shipment.pk, "send")

    def test_stale_preview_requires_new_confirmation_after_stage_change(self):
        order = self.order(production=True)
        self.pay(order)
        _, old = service.preview(101, order.pk)
        fulfillment.advance_production(order.pk, self.operator, "start")
        case, new = service.request_cancellation(101, old.pk)
        self.assertIsNone(case)
        self.assertFalse(order.cancellations.exists())
        self.assertEqual(new.basis["rate"], 30)
        self.assertNotEqual(old.pk, new.pk)
        self.assertEqual(service.request_cancellation(101, new.pk)[0].requested_basis["rate"], 30)

    def test_first_dispatched_parcel_blocks_even_old_quote(self):
        order = self.order(split=True)
        self.pay(order)
        shipment = order.shipments.get(group=OrderLine.Shipment.AVAILABLE)
        fulfillment.advance_shipment(order.pk, self.operator, shipment.pk, "ready")
        _, quote = service.preview(101, order.pk)
        fulfillment.advance_shipment(order.pk, self.operator, shipment.pk, "send")
        with self.assertRaisesMessage(ShopError, "پشتیبانی"):
            service.request_cancellation(101, quote.pk)
        with self.assertRaisesMessage(ShopError, "پشتیبانی"):
            service.preview(101, order.pk)
        self.assertFalse(order.cancellations.exists())

    def test_rejection_requires_reason_resumes_operations_and_allows_new_request(self):
        order = self.order(production=True)
        self.pay(order)
        case = self.request(order)
        self.assertFalse(fulfillment.production_queue().filter(order=order).exists())
        with self.assertRaisesMessage(ShopError, "دلیل"):
            service.review(case.pk, self.operator, "reject")
        service.review(case.pk, self.operator, "reject", "درخواست مشتری برای ادامه سفارش")
        self.assertTrue(fulfillment.production_queue().filter(order=order).exists())
        fulfillment.advance_production(order.pk, self.operator, "start")
        replacement = self.request(order)
        self.assertNotEqual(case.pk, replacement.pk)
        self.assertEqual(replacement.requested_basis["rate"], 30)
        self.assertTrue(PaymentNotice.objects.filter(text__contains="درخواست مشتری برای ادامه سفارش").exists())

    def test_old_receipt_is_verified_before_approval_but_new_payment_is_paused(self):
        order = self.order()
        receipt = self.pay(order, confirm=False)
        case = self.request(order)
        self.assertEqual(case.requested_basis["paid"], 0)
        self.assertEqual(case.requested_basis["rate"], 0)
        with self.assertRaisesMessage(ShopError, "رسیدهای پرداخت"):
            service.review(case.pk, self.operator, "approve")
        with self.assertRaisesMessage(ShopError, "متوقف"):
            payments.begin_receipt(101, order.pk)
        payments.review(receipt.pk, self.operator, "approve")
        service.review(case.pk, self.operator, "approve")
        case.refresh_from_db()
        self.assertEqual((case.final_basis["rate"], case.final_basis["refund"]), (0, 10_000_000))
        with self.assertRaisesMessage(ShopError, "قابل تغییر نیست"):
            payments.reverse_approval(receipt.pk, self.owner, "اصلاح")

    def test_no_deposit_cancellation_stays_closed_without_returning_money(self):
        order = self.order(production=True)
        case = self.request(order)
        service.review(case.pk, self.operator, "approve")
        self.assertEqual(payments.summary(order).remaining, 0)
        with self.assertRaisesMessage(ShopError, "لغو شده"):
            fulfillment.advance_production(order.pk, self.operator, "start")
        self.assertFalse(Refund.objects.exists())

    def test_preview_expiry_and_cross_customer_access(self):
        order = self.order()
        with self.assertRaisesMessage(ShopError, "پیدا نشد"):
            service.preview(202, order.pk)
        _, quote = service.preview(101, order.pk)
        with self.assertRaisesMessage(ShopError, "در دسترس نیست"):
            service.request_cancellation(202, quote.pk)
        CancellationQuote.objects.filter(pk=quote.pk).update(created=quote.created - timedelta(hours=1))
        with self.assertRaisesMessage(ShopError, "منقضی"):
            service.request_cancellation(101, quote.pk)

    def test_refund_image_is_private_and_evidence_cannot_be_reused(self):
        first = self.order()
        self.pay(first)
        case = self.request(first)
        service.review(case.pk, self.operator, "approve")
        service.record_refund(case.pk, self.operator, 10_000_000, "REF-1", image(10))
        with self.assertRaisesMessage(ShopError, "پیدا نشد"):
            service.customer_refund(202, case.pk)
        self.assertEqual(service.customer_refund(101, case.pk)[0], image(10))
        second = self.order(telegram_id=202)
        self.pay(second)
        next_case = self.request(second)
        service.review(next_case.pk, self.operator, "approve")
        for reference, evidence in [("ref-1", image(11)), ("REF-2", image(10))]:
            with self.assertRaisesMessage(ShopError, "قبلاً"):
                service.record_refund(next_case.pk, self.operator, 10_000_000, reference, evidence)
        next_case.refresh_from_db()
        self.assertEqual(next_case.status, Cancellation.Status.REFUND_PENDING)

    def test_staff_panel_review_and_refund_file_access(self):
        order = self.order()
        self.pay(order)
        case = self.request(order)
        url = reverse("cancellation_case", args=[case.pk])
        file_url = reverse("cancellation_refund_image", args=[case.pk])
        client = Client()
        client.force_login(self.customer)
        self.assertEqual(client.post(url, {"action": "approve"}).status_code, 302)
        client.force_login(self.operator)
        self.assertContains(client.get(reverse("cancellation_queue")), order.reference)
        self.assertRedirects(client.post(url, {"action": "approve"}), url)
        self.assertRedirects(client.post(url, {
            "action": "refund", "amount": "10000000", "reference": "BANK77",
            "evidence": SimpleUploadedFile("proof.png", image(20), "image/png"),
        }), url)
        response = client.get(file_url)
        self.assertEqual(b"".join(response.streaming_content), image(20))
        response.close()
        client.force_login(self.customer)
        self.assertEqual(client.get(file_url).status_code, 302)

    def test_telegram_preview_confirmation_and_shipping_support(self):
        order = self.order()
        self.pay(order)
        sent_order = self.order(telegram_id=101)
        self.pay(sent_order)
        shipment = sent_order.shipments.get()
        fulfillment.advance_shipment(sent_order.pk, self.operator, shipment.pk, "ready")
        fulfillment.advance_shipment(sent_order.pk, self.operator, shipment.pk, "send")
        SupportContact.objects.create(pk=1, username="tooba_fixture")
        self.run_bot(order.pk, sent_order.pk)
        self.assertEqual(order.cancellations.get().status, Cancellation.Status.PENDING)
        self.assertFalse(sent_order.cancellations.exists())

    @async_to_sync
    async def run_bot(self, order_id, sent_order_id):
        updates = count(1)
        dispatcher = create_dispatcher()
        user = TelegramUser(id=101, is_bot=False, first_name="Test")
        chat = Chat(id=101, type="private")
        async with Bot(token="123456:offline-cancel-test") as bot:
            with patch.object(Bot, "__call__", new_callable=AsyncMock) as send:
                async def tap(data):
                    message = Message(message_id=next(updates), date=datetime.now(utc_timezone.utc), chat=chat, from_user=user)
                    query = CallbackQuery(id=str(next(updates)), from_user=user, chat_instance="1", message=message, data=data)
                    await dispatcher.feed_update(bot, Update(update_id=next(updates), callback_query=query))
                    return [event.args[0] for event in send.await_args_list if isinstance(event.args[0], SendMessage)][-1]

                preview = await tap(f"cancel:preview:{order_id.hex}")
                self.assertIn("مبلغ استرداد", preview.text)
                pending = await tap(preview.reply_markup.inline_keyboard[0][0].callback_data)
                self.assertIn("در انتظار بررسی لغو", pending.text)
                support = await tap(f"cancel:order:{sent_order_id.hex}")
                self.assertEqual(support.reply_markup.inline_keyboard[0][0].url, "https://t.me/tooba_fixture")


class ConcurrentCancellationTests(Fixtures, TransactionTestCase):
    def setUp(self):
        self.records()

    def test_concurrent_ready_and_cancellation_cannot_succeed_together(self):
        order = self.order()
        self.pay(order)
        shipment = order.shipments.get()
        _, quote = service.preview(101, order.pk)
        gate = Barrier(2)

        def confirm():
            return service.request_cancellation(101, quote.pk)

        def mark_ready():
            return fulfillment.advance_shipment(order.pk, self.operator, shipment.pk, "ready")

        def run(action):
            close_old_connections()
            try:
                gate.wait(timeout=5)
                return action()
            except ShopError as error:
                return error
            except OperationalError as error:
                if "locked" not in str(error).lower():
                    raise
                return error
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            pending = [(operation, pool.submit(run, operation)) for operation in (confirm, mark_ready)]
            results = [(operation, task.result(timeout=10)) for operation, task in pending]
        for operation, result in results:
            if isinstance(result, OperationalError):
                try:
                    operation()
                except ShopError:
                    pass
        shipment.refresh_from_db()
        if order.cancellations.exists():
            self.assertEqual(shipment.status, Shipment.Status.WAITING)
            self.assertEqual(order.cancellations.get().requested_basis["rate"], 0)
        else:
            self.assertEqual(shipment.status, Shipment.Status.READY)
            self.assertEqual(CancellationQuote.objects.get(order=order).basis["rate"], 70)
