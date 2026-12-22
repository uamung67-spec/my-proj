from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import Client, TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from PIL import Image

from tooba.cancellations import service as cancellations
from tooba.cancellations.models import Cancellation
from tooba.catalog.models import Category, Product, Variant
from tooba.fulfillment import service as fulfillment
from tooba.fulfillment.models import Shipment
from tooba.payments import service as payments
from tooba.payments.models import PaymentDestination, Receipt
from tooba.shop import catalog, checkout
from tooba.shop.models import Order, PaymentMethod, SalesSettings


def image(number):
    content = BytesIO()
    Image.new("RGB", (5, 5), (number, 0, 0)).save(content, "PNG")
    return content.getvalue()


class ReleaseFlowTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        staff = get_user_model()
        cls.owner = staff.objects.create_superuser("release_owner")
        cls.sales = staff.objects.create_user("release_sales", is_staff=True)
        cls.shipping = staff.objects.create_user("release_shipping", is_staff=True)
        cls.customer = staff.objects.create_user("release_customer")
        SalesSettings.objects.create(pk=1, shipping_tariff=200_000, installment_rate="10")
        PaymentDestination.objects.create(pk=1, card_number="0000000000000000", account_name="Synthetic")
        category = Category.objects.create(name="پذیرایی")
        stock = Product.objects.create(name="دیس آماده", category=category, code="RC-01")
        made = Product.objects.create(name="دیس سفارشی", category=category, code="RC-02")
        cls.stock = Variant.objects.create(product=stock, code="RC-01-V1", status="available", price=12_000_000)
        cls.made = Variant.objects.create(product=made, code="RC-02-V1", status="make_to_order", price=8_000_000)

    def order(self, method, *variants, separate=False):
        for variant in variants:
            checkout.change_cart(100, variant.pk, "add")
        checkout.begin_checkout(100)
        for value in ("مشتری آزمون", "09123456789", "تهران", "تهران", "خیابان آزمایشی"):
            checkout.submit_text(100, value)
        if checkout.skip_postcode(100) == "delivery":
            checkout.select_delivery(100, "separate" if separate else "together")
        quote = checkout.select_payment(100, method)
        order, stale = checkout.confirm_order(100, quote["token"])
        self.assertIsNone(stale)
        return order

    def pay(self, order):
        result = payments.begin_receipt(100, order.pk)
        number = Receipt.objects.count() + 1
        self.assertTrue(payments.save_receipt(
            100, payments.receipt_target(100), number, str(number), image(number),
        ))
        receipt = result.next_row.installment.receipts.get(status=Receipt.Status.PENDING)
        self.assertTrue(payments.review(receipt.pk, self.sales, "approve"))

    def deliver(self, order, shipment):
        for action in ("ready", "send", "deliver"):
            fulfillment.advance_shipment(order.pk, self.shipping, shipment.pk, action)

    def produce(self, order):
        fulfillment.advance_production(order.pk, self.shipping, "start")
        fulfillment.advance_production(order.pk, self.shipping, "finish")

    def test_full_payment_through_delivery(self):
        order = self.order(PaymentMethod.FULL, self.stock)
        self.pay(order)
        self.deliver(order, order.shipments.get())
        self.assertIn("تکمیل‌شده", fulfillment.customer_tracking(100, order.pk))
        with self.assertRaisesMessage(checkout.ShopError, "پشتیبانی"):
            cancellations.preview(100, order.pk)

    def test_manual_form_loads_catalog_once_for_all_rows(self):
        client = Client()
        client.force_login(self.sales)
        with CaptureQueriesContext(connection) as queries:
            response = client.get(reverse("manual_order"))
        self.assertContains(response, self.stock.code)
        self.assertEqual(sum('FROM "catalog_variant"' in q["sql"] for q in queries), 1)

    def test_two_installments_through_production_and_delivery(self):
        order = self.order(PaymentMethod.TWO_PARTS, self.made)
        self.pay(order)
        self.produce(order)
        self.pay(order)
        self.deliver(order, order.shipments.get())
        self.assertEqual(payments.summary(order).remaining, 0)
        self.assertIn("تکمیل‌شده", fulfillment.customer_tracking(100, order.pk))

    def test_tooba_installments_through_split_shipments(self):
        order = self.order(PaymentMethod.INSTALLMENTS, self.stock, self.made, separate=True)
        self.assertEqual(order.total, 22_200_000)
        for _ in range(3):
            self.pay(order)
        self.deliver(order, order.shipments.get(group="available"))
        self.assertIn("ارسال بخشی", fulfillment.customer_tracking(100, order.pk))
        self.produce(order)
        self.deliver(order, order.shipments.get(group="made"))
        self.assertIn("تکمیل‌شده", fulfillment.customer_tracking(100, order.pk))

    def test_all_methods_can_cancel_and_refund_from_confirmed_orders(self):
        for method in PaymentMethod.values:
            with self.subTest(method=method):
                order = self.order(method, self.made)
                self.pay(order)
                if method == PaymentMethod.TWO_PARTS:
                    fulfillment.advance_production(order.pk, self.shipping, "start")
                _, quote = cancellations.preview(100, order.pk)
                case, _ = cancellations.request_cancellation(100, quote.pk)
                cancellations.review(case.pk, self.sales, "approve")
                case.refresh_from_db()
                self.assertEqual(case.status, Cancellation.Status.REFUND_PENDING)
                paid = payments.summary(order).paid
                expected = paid - (order.total * 30 // 100 if method == PaymentMethod.TWO_PARTS else 0)
                self.assertEqual(case.final_basis["refund"], expected)
                cancellations.record_refund(case.pk, self.sales, expected, f"RC-{method}", image(20 + Receipt.objects.count()))
                self.assertEqual(payments.summary(order).refunded, expected)
                self.assertIsNone(catalog.order_details(200, order.pk))
                with self.assertRaises(checkout.ShopError):
                    cancellations.customer_refund(200, case.pk)

    def preview_manual(self, client, channel="phone"):
        response = client.post(reverse("manual_order"), {
            "channel": channel, "name": "سفارش پنل", "phone": "09123456789", "province": "تهران",
            "city": "تهران", "address": "نشانی آزمایشی", "postcode": "", "delivery": "together", "payment_method": "full",
            "lines-TOTAL_FORMS": 1, "lines-INITIAL_FORMS": 0, "lines-0-variant": self.stock.pk, "lines-0-quantity": 1,
        })
        self.assertContains(response, "پیش‌نمایش سفارش پنل")
        return response.context["preview"]

    def test_phone_and_in_person_registration_and_receipt_from_panel(self):
        client = Client()
        client.force_login(self.sales)
        for number, channel in enumerate(("phone", "in_person"), 1):
            preview = self.preview_manual(client, channel)
            url = reverse("manual_order_confirm", args=[preview.pk])
            detail = reverse("catalog_admin:shop_order_change", args=[preview.pk])
            self.assertRedirects(client.post(url), detail)
            self.assertRedirects(client.post(url), detail)
            order = Order.objects.get(pk=preview.pk)
            self.assertEqual((order.channel, order.recorded_by_id, order.telegram_id), (channel, self.sales.pk, None))
            self.assertIsNone(catalog.order_details(100, order.pk))
            upload = reverse("manual_receipt", args=[order.pk])
            self.assertRedirects(client.post(upload, {
                "evidence": SimpleUploadedFile("proof.png", image(number), "image/png"),
            }), upload)
            receipt = order.installments.get().receipts.get()
            self.assertEqual(receipt.submitted_by, self.sales)
            self.assertEqual(receipt.status, Receipt.Status.PENDING)
            self.assertTrue(payments.review(receipt.pk, self.owner, "approve"))
            self.deliver(order, order.shipments.get())
            self.assertEqual(order.shipments.get().status, Shipment.Status.DELIVERED)
        self.assertEqual(Order.objects.count(), 2)

    def test_manual_preview_private_revision_and_customer_permissions(self):
        client = Client()
        client.force_login(self.sales)
        draft = self.preview_manual(client)
        url = reverse("manual_order_confirm", args=[draft.pk])
        another = Client()
        another.force_login(self.shipping)
        self.assertRedirects(another.post(url), reverse("manual_order"))
        self.assertFalse(Order.objects.exists())
        Variant.objects.filter(pk=self.stock.pk).update(price=10_000_000)
        changed = client.post(url)
        self.assertContains(changed, "صورتحساب تازه")
        latest = changed.context["preview"]
        self.assertEqual(latest.invoice["total"], 10_200_000)
        self.assertFalse(Order.objects.exists())
        client.force_login(self.customer)
        self.assertEqual(client.post(reverse("manual_order_confirm", args=[latest.pk])).status_code, 302)
        self.assertFalse(Order.objects.exists())
