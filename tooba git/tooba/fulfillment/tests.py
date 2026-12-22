from datetime import datetime, time, timedelta, timezone as utc_timezone
from importlib import import_module
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import jdatetime
from asgiref.sync import async_to_sync
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import SendMessage
from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone
from PIL import Image

from tooba.catalog.models import Category, Product, Variant
from tooba.payments import notices, service as payments
from tooba.payments.models import PaymentDestination, PaymentNotice, Receipt
from tooba.shop.checkout import ShopError
from tooba.shop.models import Delivery, Order, OrderLine, PaymentMethod

from . import reminders, service
from .models import FulfillmentEvent, InstallmentReminder, Production, ReminderSchedule, Shipment


class FulfillmentTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.operator = User.objects.create_user("ship_staff", is_staff=True)
        cls.owner = User.objects.create_superuser("shop_owner")
        cls.customer = User.objects.create_user("customer")
        PaymentDestination.objects.create(pk=1, card_number="0000000000000000", account_name="آزمایشی")
        category = Category.objects.create(name="دسته")
        product = Product.objects.create(name="محصول", code="TEST", category=category)
        cls.available = Variant.objects.create(product=product, code="TEST-V1", price=1000, status="available")
        cls.made = Variant.objects.create(product=product, code="TEST-V2", price=1000, status="make_to_order")

    def order(self, method=PaymentMethod.FULL, *, mixed=False, separate=False, stock_only=False, telegram_id=100):
        order = Order.objects.create(
            telegram_id=telegram_id, channel=Order.Channel.TELEGRAM, customer_name="خریدار",
            province="تهران", city="تهران", address="آدرس آزمایشی", phone="09123456789",
            payment_method=method, delivery=Delivery.SEPARATE if separate else Delivery.TOGETHER,
            shipment_count=2 if separate else 1, free_shipments=0, shipping_tariff=0, shipping_cost=0,
            items_total=1000, installment_rate=0, installment_fee=0, total=1000,
        )
        variants = [self.available] if stock_only else [self.made]
        if mixed:
            variants.append(self.available)
        for variant in variants:
            group = OrderLine.Shipment.TOGETHER
            if separate:
                group = OrderLine.Shipment.MADE if variant == self.made else OrderLine.Shipment.AVAILABLE
            OrderLine.objects.create(
                order=order, variant=variant, product_code=variant.product.code, variant_code=variant.code,
                name=variant.product.name, status_at_order=variant.status, quantity=1, unit_price=variant.price, shipment=group,
            )
        payments.create_plan(order)
        service.initialize(order)
        return order

    def pay(self, order, *, actual=None):
        payments.begin_receipt(order.telegram_id, order.pk)
        raw = BytesIO()
        number = Receipt.objects.count() + 1
        Image.new("RGB", (3, 3), (number, 0, 0)).save(raw, "PNG")
        payments.save_receipt(order.telegram_id, payments.receipt_target(order.telegram_id), number, str(number), raw.getvalue())
        receipt = Receipt.objects.get(source_message=f"telegram:{order.telegram_id}:{number}")
        if actual is None:
            payments.review(receipt.pk, self.operator, "approve")
        else:
            payments.review(receipt.pk, self.owner, "adjust", "مبلغ بررسی شد", actual=actual)
        return receipt

    def test_two_phase_first_payment_allows_production_but_not_shipping(self):
        order = self.order(PaymentMethod.TWO_PARTS)
        shipment = order.shipments.get()
        self.assertFalse(service.production_queue().filter(order=order).exists())
        with self.assertRaisesMessage(ShopError, "شرط پرداخت"):
            service.advance_production(order.pk, self.operator, "start")
        self.pay(order, actual=200)
        self.assertFalse(service.production_queue().filter(order=order).exists())
        with self.assertRaisesMessage(ShopError, "شرط پرداخت"):
            service.advance_production(order.pk, self.operator, "start")
        self.pay(order)
        self.assertTrue(service.production_queue().filter(order=order).exists())
        self.assertEqual(Production.objects.get(order=order).status, Production.Status.WAITING)
        service.advance_production(order.pk, self.operator, "start")
        service.advance_production(order.pk, self.operator, "finish")
        with self.assertRaisesMessage(ShopError, "تسویه نشده"):
            service.advance_shipment(order.pk, self.operator, shipment.pk, "ready")
        self.pay(order)
        self.assertTrue(service.shipment_queue().filter(pk=shipment.pk).exists())
        service.advance_shipment(order.pk, self.operator, shipment.pk, "ready")

    def test_tooba_installments_require_full_payment_before_production(self):
        order = self.order(PaymentMethod.INSTALLMENTS)
        for _ in range(2):
            self.pay(order)
        with self.assertRaisesMessage(ShopError, "شرط پرداخت"):
            service.advance_production(order.pk, self.operator, "start")
        self.assertFalse(service.production_queue().filter(order=order).exists())
        self.pay(order)
        service.advance_production(order.pk, self.operator, "start")
        self.assertEqual(Production.objects.get(order=order).status, Production.Status.STARTED)

    def test_split_shipping_partial_status_and_manual_delivery(self):
        order = self.order(mixed=True, separate=True)
        stock = order.shipments.get(group=OrderLine.Shipment.AVAILABLE)
        made = order.shipments.get(group=OrderLine.Shipment.MADE)
        self.pay(order)
        self.assertEqual(list(service.shipment_queue().values_list("pk", flat=True)), [stock.pk])
        service.advance_shipment(order.pk, self.operator, stock.pk, "ready")
        service.advance_shipment(order.pk, self.operator, stock.pk, "send", "TRACK-01")
        self.assertIn("ارسال بخشی", service.customer_tracking(100, order.pk))
        self.assertIn("TRACK-01", service.customer_tracking(100, order.pk))
        with self.assertRaisesMessage(ShopError, "هنوز آماده نشده"):
            service.advance_shipment(order.pk, self.operator, made.pk, "ready")
        service.advance_shipment(order.pk, self.operator, stock.pk, "deliver")
        service.advance_production(order.pk, self.operator, "start")
        service.advance_production(order.pk, self.operator, "finish")
        service.advance_shipment(order.pk, self.operator, made.pk, "ready")
        service.advance_shipment(order.pk, self.operator, made.pk, "send")
        service.advance_shipment(order.pk, self.operator, made.pk, "deliver")
        self.assertIn("تکمیل‌شده", service.customer_tracking(100, order.pk))
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PAID)

    def test_single_mixed_shipment_waits_for_production(self):
        order = self.order(mixed=True)
        shipment = order.shipments.get()
        self.pay(order)
        self.assertFalse(service.shipment_queue().filter(order=order).exists())
        with self.assertRaisesMessage(ShopError, "هنوز آماده نشده"):
            service.advance_shipment(order.pk, self.operator, shipment.pk, "ready")
        service.advance_production(order.pk, self.operator, "start")
        service.advance_production(order.pk, self.operator, "finish")
        service.advance_shipment(order.pk, self.operator, shipment.pk, "ready")
        self.assertTrue(service.shipment_queue().filter(order=order).exists())

    def test_reversed_payment_blocks_dispatch_even_if_already_ready(self):
        order = self.order(stock_only=True)
        receipt = self.pay(order)
        shipment = order.shipments.get()
        self.assertFalse(Production.objects.filter(order=order).exists())
        service.advance_shipment(order.pk, self.operator, shipment.pk, "ready")
        payments.reverse_approval(receipt.pk, self.owner, "اصلاح تأیید")
        with self.assertRaisesMessage(ShopError, "تسویه نشده"):
            service.advance_shipment(order.pk, self.operator, shipment.pk, "send")
        shipment.refresh_from_db()
        self.assertEqual(shipment.status, Shipment.Status.READY)

    def test_date_override_and_note_are_audited_and_notified(self):
        order = self.order()
        self.pay(order)
        # Local midnight has already passed in Tehran.
        started = datetime(2026, 12, 21, 21, tzinfo=utc_timezone.utc)
        with patch("django.utils.timezone.now", return_value=started):
            service.advance_production(order.pk, self.operator, "start")
            production = Production.objects.get(order=order)
            first_date = timezone.localdate(started) + timedelta(days=20)
            self.assertEqual(production.estimated_ready_on, first_date)
            with self.assertRaisesMessage(ShopError, "دلیل"):
                service.update_customer(order.pk, self.operator, "production_date", "", first_date)
            changed = first_date + timedelta(days=4)
            service.update_customer(order.pk, self.operator, "production_date", "تأخیر تأمین چوب", changed)
            ship = order.shipments.get()
            service.update_customer(order.pk, self.operator, "delivery_date", "برآورد شرکت حمل",
                                    changed + timedelta(days=2), ship.pk)
            note = "به‌محض آماده‌شدن خبر می‌دهیم."
            self.assertTrue(service.update_customer(order.pk, self.operator, "note", note))
            self.assertFalse(service.update_customer(order.pk, self.operator, "note", note))
        event = order.fulfillment_events.get(action=FulfillmentEvent.Action.PRODUCTION_DATE)
        self.assertEqual((event.actor_id, event.old_date, event.new_date), (self.operator.pk, first_date, changed))
        self.assertTrue(PaymentNotice.objects.filter(order=order, text__contains="تأخیر تأمین چوب").exists())
        self.assertIn("برآورد شرکت حمل", service.customer_tracking(100, order.pk))
        with self.assertRaisesMessage(ShopError, "یافت نشد"):
            service.customer_tracking(200, order.pk)

    def test_duplicate_and_wrong_order_transitions_do_not_generate_notice(self):
        first = self.order(stock_only=True)
        second = self.order(stock_only=True, telegram_id=200)
        self.pay(first)
        shipment = first.shipments.get()
        with self.assertRaisesMessage(ShopError, "پیدا نشد"):
            service.advance_shipment(first.pk, self.operator, second.shipments.get().pk, "ready")
        service.advance_shipment(first.pk, self.operator, shipment.pk, "ready")
        with self.assertRaisesMessage(ShopError, "سازگار نیست"):
            service.advance_shipment(first.pk, self.operator, shipment.pk, "ready")
        self.assertEqual(first.fulfillment_events.count(), 1)

    def test_panel_queues_and_posted_dates_respect_permissions(self):
        order = self.order(stock_only=True)
        self.pay(order)
        shipment = order.shipments.get()
        url = reverse("fulfillment_order", args=[order.pk])
        client = Client()
        client.force_login(self.customer)
        self.assertEqual(client.post(url, {"action": "ready", "shipment": shipment.pk}).status_code, 302)
        shipment.refresh_from_db()
        self.assertEqual(shipment.status, Shipment.Status.WAITING)
        client.force_login(self.operator)
        self.assertContains(client.get(reverse("fulfillment_shipping")), order.reference)
        self.assertContains(client.get(reverse("catalog_admin:shop_order_change", args=[order.pk])), url)
        self.assertRedirects(client.post(url, {"action": "ready", "shipment": shipment.pk}), url)
        tomorrow = jdatetime.date.fromgregorian(date=timezone.localdate() + timedelta(days=1)).strftime("%Y/%m/%d")
        self.assertRedirects(client.post(url, {
            "action": "delivery_date", "shipment": shipment.pk, "day": tomorrow, "note": "برآورد ارسال",
        }), url)
        self.assertContains(client.get(url), "برآورد ارسال")
        self.assertContains(client.post(url, {
            "action": "delivery_date", "shipment": shipment.pk, "day": "۱۴۰۵/۰۶/۳۲", "note": "نامعتبر",
        }), "تاریخ شمسی معتبر")

    def test_reminders_are_deduplicated_respect_tehran_hour_and_alert_staff(self):
        day = timezone.localdate()
        order = self.order(PaymentMethod.INSTALLMENTS)
        ReminderSchedule.objects.create(pk=1, send_at=time(10))
        local_zone = timezone.get_default_timezone()
        before = datetime.combine(day, time(9, 59), tzinfo=local_zone)
        due = datetime.combine(day, time(10), tzinfo=local_zone)
        self.assertEqual(reminders.schedule_reminders(before), 0)
        self.assertEqual(reminders.schedule_reminders(due), 1)
        with patch.object(reminders, "_schedule_order") as schedule_order:
            self.assertEqual(reminders.schedule_reminders(due), 0)
            schedule_order.assert_not_called()
        later = due + timedelta(days=1)
        self.assertEqual(reminders.schedule_reminders(later), 1)
        self.assertEqual(reminders.schedule_reminders(later + timedelta(days=3)), 0)
        overdue = InstallmentReminder.objects.get(kind=InstallmentReminder.Kind.OVERDUE)
        self.assertTrue(overdue.notice.text.startswith(f"سفارش {order.reference}"))
        self.assertEqual(InstallmentReminder.objects.count(), 2)
        client = Client()
        client.force_login(self.operator)
        self.assertContains(client.get(reverse("dashboard")), "اعلان دیرکرد اقساط (1)")
        self.assertContains(client.get(reverse("fulfillment_overdue")), order.reference)
        self.assertRedirects(client.post(reverse("fulfillment_acknowledge", args=[overdue.pk])), reverse("fulfillment_overdue"))
        overdue.refresh_from_db()
        self.assertEqual(overdue.acknowledged_by, self.operator)
        self.assertNotContains(client.get(reverse("fulfillment_overdue")), order.reference)

    def test_scheduler_uses_installment_balance_and_skips_paid_queued_reminder(self):
        order = self.order(PaymentMethod.INSTALLMENTS)
        due = timezone.localdate()
        after_hour = datetime.combine(due, time(12), tzinfo=timezone.get_default_timezone())
        reminders.schedule_reminders(after_hour)
        scheduled = InstallmentReminder.objects.get().notice
        self.pay(order)
        self.assertFalse(reminders.should_deliver(scheduled))
        sender = SimpleNamespace(send_message=AsyncMock())
        async_to_sync(notices.deliver_next)(sender)
        sender.send_message.assert_not_awaited()
        scheduled.refresh_from_db()
        self.assertIsNotNone(scheduled.stopped_at)
        self.assertEqual(reminders.schedule_reminders(after_hour + timedelta(days=1)), 0)

    def test_resume_schedules_overdue_once_only_for_unpaid_installments(self):
        order = self.order(PaymentMethod.INSTALLMENTS)
        another = self.order(PaymentMethod.FULL, telegram_id=200)
        after_hour = datetime.combine(timezone.localdate() + timedelta(days=4), time(12),
                                      tzinfo=timezone.get_default_timezone())
        self.assertEqual(reminders.schedule_reminders(after_hour), 1)
        alert = InstallmentReminder.objects.get()
        self.assertEqual((alert.installment.order, alert.kind), (order, InstallmentReminder.Kind.OVERDUE))
        self.assertFalse(InstallmentReminder.objects.filter(installment__order=another).exists())

    def test_fulfillment_notice_retries_without_losing_date_change(self):
        order = self.order(stock_only=True)
        shipment = order.shipments.get()
        day = timezone.localdate() + timedelta(days=2)
        service.update_customer(order.pk, self.operator, "delivery_date", "تغییر برنامه حمل", day, shipment.pk)
        sender = SimpleNamespace(send_message=AsyncMock(side_effect=TelegramNetworkError(
            method=SendMessage(chat_id=100, text="fixture"), message="simulated network error",
        )))
        async_to_sync(notices.deliver_next)(sender)
        notice = PaymentNotice.objects.get(order=order)
        self.assertEqual(notice.attempts, 1)
        self.assertIsNone(notice.sent_at)
        shipment.refresh_from_db()
        self.assertEqual(shipment.estimated_delivery_on, day)
        PaymentNotice.objects.filter(pk=notice.pk).update(available_at=timezone.now() - timedelta(seconds=1))
        sender.send_message.side_effect = None
        async_to_sync(notices.deliver_next)(sender)
        notice.refresh_from_db()
        self.assertIsNotNone(notice.sent_at)
        self.assertEqual(order.fulfillment_events.count(), 1)

    def test_legacy_backfill_preserves_shipment_group_and_is_idempotent(self):
        migration = import_module("tooba.fulfillment.migrations.0002_backfill_fulfillment")
        legacy = self.order(mixed=True, separate=True)
        legacy.shipments.all().delete()
        Production.objects.filter(order=legacy).delete()
        for _ in range(2):
            migration.backfill_fulfillment(apps, SimpleNamespace(connection=connection))
        self.assertEqual(legacy.shipments.count(), 2)
        self.assertEqual(Production.objects.filter(order=legacy).count(), 1)
