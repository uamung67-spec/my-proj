from datetime import datetime, timezone
from decimal import Decimal
from itertools import count
from unittest.mock import AsyncMock, patch

from aiogram import Bot
from aiogram.methods import SendMessage, SendPhoto
from aiogram.types import CallbackQuery, Chat, Message, Update, User as TelegramUser
from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import Client, TestCase
from django.urls import reverse

from tooba.bot import create_dispatcher
from tooba.catalog.models import Category, Photo, Product, Variant

from . import catalog, checkout
from .models import Cart, Delivery, Order, OrderLine, PaymentMethod, SalesSettings


class ShopTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        category = Category.objects.create(name="ظرف پذیرایی")
        product = Product.objects.create(code="TW-0001", name="دیس چوبی گردوی یک", category=category)
        cls.available = Variant.objects.create(
            product=product, code="TW-0001-V01", price=12_000_000, status=Variant.Status.AVAILABLE,
        )
        cls.made = Variant.objects.create(
            product=product, code="TW-0001-V02", price=8_000_000, status=Variant.Status.MAKE_TO_ORDER,
        )
        cls.hidden = Variant.objects.create(
            product=product, code="TW-0001-V03", price=2_000_000, status=Variant.Status.INACTIVE,
        )
        Photo.objects.create(product=product, position=1, url="https://example.com/plate.jpg")
        cls.settings = SalesSettings.objects.create(pk=1, shipping_tariff=200_000, installment_rate=Decimal("10.00"))

    def contact(self, user_id=101, address="خیابان طوبی پلاک ۱۰"):
        checkout.begin_checkout(user_id)
        for value in ("مشتری آزمایشی", "+۹۸۹۱۲۳۴۵۶۷۸۹", "تهران", "تهران", address):
            checkout.submit_text(user_id, value)
        return checkout.skip_postcode(user_id)

    def quote(self, user_id=101, method=PaymentMethod.FULL, mixed=False, separate=False):
        checkout.change_cart(user_id, self.available.pk, "add")
        if mixed:
            checkout.change_cart(user_id, self.made.pk, "add")
        step = self.contact(user_id)
        if mixed:
            self.assertEqual(step, "delivery")
            checkout.select_delivery(user_id, Delivery.SEPARATE if separate else Delivery.TOGETHER)
        else:
            self.assertEqual(step, "payment")
        return checkout.select_payment(user_id, method)

    def test_search_matches_persian_arabic_letters_codes_and_category(self):
        for text in ("ديس چوبي يك", "ظرف پذيرايي", "tw-۰۰۰۱"):
            checkout.begin_search(101)
            checkout.submit_text(101, text)
            _, rows, _ = catalog.search(101, 0)
            self.assertEqual([key for key, _ in rows], [self.available.product_id])
        checkout.begin_search(101)
        checkout.submit_text(101, "TW-۰۰۰۱-V۰۲")
        self.assertEqual(catalog.search(101, 0)[1][0][1][3], self.made.pk)
        checkout.begin_search(101)
        checkout.submit_text(101, self.hidden.code)
        self.assertEqual(catalog.search(101, 0)[1], [])
        self.assertIsNone(catalog.variant_card(self.hidden.pk))

    def test_number_in_unmatched_persian_name_does_not_match_sku(self):
        checkout.begin_search(101)
        checkout.submit_text(101, "نام نامرتبط ۰۰۰۱")
        self.assertEqual(catalog.search(101, 0)[1], [])

    def test_hidden_product_is_omitted_from_categories_products_and_cart(self):
        Product.objects.filter(pk=self.available.product_id).update(is_active=False)
        self.assertEqual(catalog.categories(0)[0], [])
        self.assertEqual(catalog.products(self.available.product.category_id, 0)[0], [])
        with self.assertRaisesMessage(checkout.ShopError, "دیگر قابل سفارش نیست"):
            checkout.change_cart(101, self.available.pk, "add")

    def test_cart_accepts_persian_quantity_and_isolates_customers(self):
        checkout.ask_quantity(101, self.available.pk, "add")
        with self.assertRaises(checkout.ShopError):
            checkout.submit_text(101, "۰")
        self.assertEqual(checkout.submit_text(101, "۳"), "cart")
        self.assertEqual(checkout.cart_rows(101)[0].quantity, 3)
        self.assertEqual(checkout.cart_rows(202), [])
        checkout.ask_quantity(101, self.available.pk, "set")
        checkout.submit_text(101, "۲")
        self.assertEqual(checkout.cart_rows(101)[0].quantity, 2)
        checkout.change_cart(101, self.available.pk, "remove")
        self.assertEqual(checkout.cart_rows(101), [])

    def test_contact_validation_and_tariff_configuration(self):
        checkout.change_cart(101, self.available.pk, "add")
        SalesSettings.objects.all().delete()
        with self.assertRaisesMessage(checkout.ShopError, "تعرفه"):
            checkout.begin_checkout(101)
        self.settings.save(force_insert=True)
        checkout.begin_checkout(101)
        checkout.submit_text(101, "خریدار")
        with self.assertRaises(checkout.ShopError):
            checkout.submit_text(101, "123")
        for value in ("۰۹۱۲۳۴۵۶۷۸۹", "تهران", "تهران", "خیابان طوبی"):
            checkout.submit_text(101, value)
        with self.assertRaises(checkout.ShopError):
            checkout.submit_text(101, "1234")
        checkout.submit_text(101, "۱۲۳۴۵۶۷۸۹۰")
        with self.assertRaises(checkout.ShopError):
            checkout.select_payment(101, "snap_pay")
        quote = checkout.select_payment(101, PaymentMethod.TWO_PARTS)
        self.assertEqual(quote["contact"]["postcode"], "1234567890")

    def test_mixed_split_at_threshold_and_snapshot_after_catalog_edit(self):
        quote = self.quote(mixed=True, separate=True)
        self.assertEqual((quote["items_total"], quote["shipment_count"], quote["free_shipments"],
                          quote["shipping_cost"], quote["total"]), (20_000_000, 2, 1, 200_000, 20_200_000))
        order, refreshed = checkout.confirm_order(101, quote["token"])
        self.assertIsNone(refreshed)
        self.assertEqual(order.phone, "09123456789")
        self.assertEqual(order.status, Order.Status.AWAITING_PAYMENT)
        self.assertEqual(set(order.lines.values_list("shipment", flat=True)),
                         {OrderLine.Shipment.AVAILABLE, OrderLine.Shipment.MADE})
        Product.objects.filter(pk=self.available.product_id).update(name="نام تازه")
        Variant.objects.filter(pk=self.available.pk).update(price=1, status=Variant.Status.INACTIVE)
        SalesSettings.objects.update(shipping_tariff=990_000)
        historical = catalog.order_details(101, order.pk)
        self.assertEqual(historical.total, 20_200_000)
        self.assertEqual(historical.lines.first().unit_price, 12_000_000)
        self.assertEqual(historical.lines.first().name, "دیس چوبی گردوی یک")
        self.assertEqual(checkout.cart_rows(101), [])

    def test_mixed_together_has_one_free_shipment(self):
        quote = self.quote(mixed=True)
        self.assertEqual((quote["shipment_count"], quote["free_shipments"], quote["shipping_cost"]), (1, 1, 0))
        order, _ = checkout.confirm_order(101, quote["token"])
        self.assertEqual(set(order.lines.values_list("shipment", flat=True)), {OrderLine.Shipment.TOGETHER})

    def test_installment_fee_does_not_qualify_shipping_and_rounds_half_up(self):
        Variant.objects.filter(pk=self.available.pk).update(price=19_000_005)
        quote = self.quote(method=PaymentMethod.INSTALLMENTS)
        self.assertEqual((quote["free_shipments"], quote["shipping_cost"],
                          quote["installment_fee"], quote["total"]), (0, 200_000, 1_900_001, 21_100_006))

    def test_production_only_order_is_accepted(self):
        checkout.change_cart(101, self.made.pk, "add")
        self.contact()
        quote = checkout.select_payment(101, PaymentMethod.TWO_PARTS)
        order, _ = checkout.confirm_order(101, quote["token"])
        self.assertEqual(order.lines.get().status_at_order, Variant.Status.MAKE_TO_ORDER)
        self.assertEqual((order.total, order.payment_method), (8_200_000, PaymentMethod.TWO_PARTS))

    def test_price_and_tariff_change_requires_a_new_confirmation(self):
        quote = self.quote()
        Variant.objects.filter(pk=self.available.pk).update(price=13_000_000)
        SalesSettings.objects.update(shipping_tariff=300_000)
        order, refreshed = checkout.confirm_order(101, quote["token"])
        self.assertIsNone(order)
        self.assertFalse(Order.objects.exists())
        self.assertEqual(refreshed["total"], 13_300_000)
        self.assertNotEqual(refreshed["token"], quote["token"])
        with self.assertRaises(checkout.ShopError):
            checkout.confirm_order(101, quote["token"])
        self.assertEqual(checkout.confirm_order(101, refreshed["token"])[0].total, 13_300_000)

    def test_inactive_or_reclassified_line_blocks_confirmation(self):
        quote = self.quote(mixed=True, separate=True)
        Variant.objects.filter(pk=self.made.pk).update(status=Variant.Status.AVAILABLE)
        with self.assertRaisesMessage(checkout.ShopError, "ترکیب سبد تغییر کرده"):
            checkout.confirm_order(101, quote["token"])
        Variant.objects.filter(pk=self.made.pk).update(status=Variant.Status.INACTIVE)
        with self.assertRaisesMessage(checkout.ShopError, "دیگر قابل سفارش نیست"):
            checkout.confirm_order(101, quote["token"])
        self.assertFalse(Order.objects.exists())

    def test_order_confirmation_is_idempotent_and_private(self):
        quote = self.quote()
        order, _ = checkout.confirm_order(101, quote["token"])
        duplicate, _ = checkout.confirm_order(101, quote["token"])
        self.assertEqual((duplicate.pk, Order.objects.count()), (order.pk, 1))
        self.assertIsNone(catalog.order_details(202, order.pk))
        with self.assertRaises(checkout.ShopError):
            checkout.confirm_order(202, quote["token"])

    def test_failed_line_write_does_not_create_order_or_clear_cart(self):
        quote = self.quote()
        with patch("tooba.shop.checkout.OrderLine.objects.bulk_create", side_effect=IntegrityError):
            with self.assertRaises(IntegrityError):
                checkout.confirm_order(101, quote["token"])
        self.assertFalse(Order.objects.exists())
        self.assertEqual(checkout.cart_rows(101)[0].quantity, 1)
        self.assertEqual(Cart.objects.get(telegram_id=101).quote["token"], quote["token"])

    def test_admin_can_update_tariff_and_find_read_only_order(self):
        order, _ = checkout.confirm_order(101, self.quote()["token"])
        client = Client()
        client.force_login(get_user_model().objects.create_user("staff_sales", is_staff=True))
        settings_url = reverse("catalog_admin:shop_salessettings_change", args=[1])
        self.assertEqual(client.post(settings_url, {
            "shipping_tariff": "400000", "installment_rate": "12.50",
        }).status_code, 302)
        self.assertEqual(SalesSettings.objects.get().shipping_tariff, 400_000)
        orders_url = reverse("catalog_admin:shop_order_changelist")
        for term in (order.reference, "مشتری", order.phone):
            self.assertContains(client.get(orders_url, {"q": term}), order.reference)
        order_url = reverse("catalog_admin:shop_order_change", args=[order.pk])
        self.assertContains(client.get(order_url), "خیابان طوبی")
        self.assertEqual(client.post(order_url, {"total": "1"}).status_code, 403)

    @async_to_sync
    async def test_telegram_dispatcher_checkout_and_search_without_network(self):
        dispatcher = create_dispatcher()
        updates = count(1)
        chat = Chat(id=101, type="private")
        user = TelegramUser(id=101, is_bot=False, first_name="Test")

        def message(text=None):
            return Message(message_id=next(updates), date=datetime.now(timezone.utc),
                           chat=chat, from_user=user, text=text)

        async with Bot(token="123456:offline-shop-test") as bot:
            with patch.object(Bot, "__call__", new_callable=AsyncMock) as send:
                async def tap(data):
                    event = CallbackQuery(id=str(next(updates)), from_user=user, chat_instance="1",
                                          message=message(), data="shop:" + data)
                    await dispatcher.feed_update(bot, Update(update_id=next(updates), callback_query=event))

                async def type_text(text):
                    await dispatcher.feed_update(bot, Update(update_id=next(updates), message=message(text)))

                def last_message():
                    return [call.args[0] for call in send.await_args_list if isinstance(call.args[0], SendMessage)][-1]

                await tap("search")
                await type_text("tw-۰۰۰۱")
                self.assertIn("نتیجه", last_message().text)
                await tap(f"product:{self.available.product_id}:0")
                self.assertIn("یکی از تنوع‌ها", last_message().text)
                await tap(f"photo:{self.available.product_id}:0")
                gallery_calls = [call.args[0] for call in send.await_args_list if isinstance(call.args[0], SendPhoto)]
                self.assertEqual(gallery_calls[-1].photo, "https://example.com/plate.jpg")
                await tap(f"add:{self.available.pk}")
                self.assertIn("سبد خرید به‌روز شد", last_message().text)
                await tap("checkout")
                for value in ("مشتری", "09123456789", "تهران", "تهران", "خیابان نمونه"):
                    await type_text(value)
                await tap("skip")
                self.assertIn("اقساط طوبی وود", str(last_message().reply_markup))
                self.assertNotIn("snap", str(last_message().reply_markup))
                await tap("payment:full")
                self.assertIn("هزینهٔ ارسال در صورتحساب", last_message().text)
                confirm = last_message().reply_markup.inline_keyboard[0][0].callback_data
                await tap(confirm.removeprefix("shop:"))
                self.assertIn("ثبت شد", last_message().text)
                detail = last_message().reply_markup.inline_keyboard[0][0].callback_data
                await tap(detail.removeprefix("shop:"))
                self.assertIn("در انتظار پرداخت", last_message().text)
                tracking = next(
                    item.callback_data for row in last_message().reply_markup.inline_keyboard for item in row
                    if item.callback_data.startswith("shop:tracking:")
                )
                await tap(tracking.removeprefix("shop:"))
                self.assertIn("مرسولهٔ «یکجا»: در انتظار ارسال", last_message().text)
                self.assertEqual(await Order.objects.filter(telegram_id=101).acount(), 1)
