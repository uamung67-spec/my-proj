from datetime import datetime, timezone
from io import BytesIO
from itertools import count
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

from aiogram import Bot
from aiogram.methods import SendMessage, SendPhoto
from aiogram.types import CallbackQuery, Chat, Message, MessageEntity, Update, User as TelegramUser
from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from PIL import Image

from tooba.bot import create_dispatcher
from tooba.cancellations.models import SupportContact
from tooba.catalog.models import Category, Product, Variant
from tooba.shop import checkout
from tooba.shop.checkout import ShopError

from . import service
from .models import CareArticle, Complement, GuideOption, GuideQuestion


class GuidanceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(name="چوب")
        cls.a = cls.variant("A", price=1_100_000, usage="پذيرايي", style="ساده", dimensions="۳۰×۴۰ سانتی‌متر")
        cls.b = cls.variant("B", price=1_200_000, usage="هدیه", style="مدرن", dimensions="۳۰۰×۴۰۰ mm")
        cls.c = cls.variant("C", price=1_400_000, usage="پذیرایی، هدیه", style="کلاسیک", status="make_to_order")
        cls.d = cls.variant("D", price=1_400_000, usage="پذیرایی", style="کلاسیک")
        cls.expensive = cls.variant("E", price=4_000_000, usage="پذیرایی", style="مدرن")
        cls.disabled = cls.variant("F", price=500_000, usage="پذیرایی", style="مدرن", status="inactive")
        cls.hidden = cls.variant("G", price=500_000, usage="پذیرایی", style="مدرن")
        Product.objects.filter(pk=cls.hidden.product_id).update(is_active=False)
        cls.staff = get_user_model().objects.create_user("guidance_staff", is_staff=True)
        cls.customer = get_user_model().objects.create_user("guidance_customer")

    @classmethod
    def variant(cls, code, **kwargs):
        product = Product.objects.create(name=f"ظرف {code}", code=code, category=cls.category)
        return Variant.objects.create(product=product, code=f"{code}-V01",
                                      **{"status": "available", "material": "گردو", **kwargs})

    def choose(self, state, kind, label, user=100):
        pk = GuideOption.objects.get(question__kind=kind, label=label).pk
        return service.answer_guide(user, state["token"], pk)

    def run_guide(self, *, budget="تا سه میلیون", usage="پذیرایی", style="مدرن", user=100):
        state = service.start_guide(user)
        for kind, label in (("budget", budget), ("usage", usage), ("style", style)):
            state = self.choose(state, kind, label, user) if label else service.answer_guide(user, state["token"])
        return state

    def test_rank_excludes_budget_and_inactive_then_uses_default_weights_and_tie_break(self):
        results = self.run_guide()["results"]
        self.assertEqual([entry.variant.code for entry in results], ["A-V01", "C-V01", "D-V01"])
        self.assertEqual([entry.score for entry in results], [2, 2, 2])
        self.assertEqual(results[0].reasons, (("کاربرد", "پذيرايي"),))

    def test_admin_can_change_weight_and_new_session_ranks_using_updated_rule(self):
        question = GuideQuestion.objects.get(kind="style")
        url = reverse("catalog_admin:guidance_guidequestion_change", args=[question.pk])
        client = Client()
        client.force_login(self.staff)
        self.assertEqual(client.post(url, {
            "prompt": question.prompt, "position": question.position, "enabled": "on", "weight": 5,
        }).status_code, 302)
        result = self.run_guide()["results"][0]
        self.assertEqual((result.variant.code, result.score, result.reasons), ("B-V01", 5, (("سبک", "مدرن"),)))

    def test_tight_budget_and_unmatched_preferences_return_no_products(self):
        self.assertEqual(self.run_guide(budget="تا یک میلیون")["results"], [])
        option = GuideOption.objects.get(question__kind="usage", label="پذیرایی")
        option.values = "آشپزی صنعتی"
        option.save()
        self.assertEqual(self.run_guide(style=None)["results"], [])

    def test_guidance_returns_at_most_one_variant_per_product(self):
        Variant.objects.create(
            product=self.a.product, code="A-V02", status="available", usage="پذیرایی",
            style="مدرن", price=1_100_000,
        )
        result = self.run_guide()["results"]
        self.assertEqual(len(result), 3)
        self.assertEqual(result[0].variant.code, "A-V02")
        self.assertEqual(len({entry.variant.product_id for entry in result}), 3)

    def test_custom_budget_is_persian_numeric_and_can_revisit_previous_answer(self):
        state = service.start_guide(100)
        service.ask_budget(100, state["token"])
        with self.assertRaisesMessage(ShopError, "عدد صحیح"):
            service.submit_budget_if_waiting(100, "یک میلیون")
        state = service.submit_budget_if_waiting(100, "۱٬۱۰۰٬۰۰۰")
        state = service.answer_guide(100, state["token"])
        state = service.answer_guide(100, state["token"])
        self.assertEqual(state["budget"], 1_100_000)
        self.assertEqual([row.variant.code for row in state["results"]], ["A-V01"])
        self.assertEqual(service.go_back(100, state["token"])["kind"], "style")

    def test_old_option_or_changed_configuration_does_not_apply_to_session(self):
        initial = service.start_guide(100)
        unrelated = GuideOption.objects.get(question__kind="style", label="مدرن")
        with self.assertRaisesMessage(ShopError, "متعلق"):
            service.answer_guide(100, initial["token"], unrelated.pk)
        GuideQuestion.objects.filter(kind="style").update(weight=9)
        with self.assertRaisesMessage(ShopError, "قدیمی"):
            service.guide_page(100, initial["token"])
        with self.assertRaisesMessage(ShopError, "قدیمی"):
            service.guide_page(101, initial["token"])

    def test_typing_budget_does_not_capture_text_after_customer_enters_search(self):
        state = service.start_guide(100)
        service.ask_budget(100, state["token"])
        checkout.begin_search(100)
        self.assertIsNone(service.submit_budget_if_waiting(100, "ظرف"))
        self.assertEqual(checkout.submit_text(100, "ظرف"), "results")

    def test_comparison_is_private_limits_three_and_filters_disabled_variants(self):
        for variant in (self.a, self.b, self.c, self.a):
            service.change_comparison(100, "add", variant.pk)
        self.assertEqual([item.pk for item in service.comparison(100)], [self.a.pk, self.b.pk, self.c.pk])
        service.change_comparison(101, "add", self.b.pk)
        self.assertEqual(len(service.comparison(100)), 3)
        self.assertEqual([item.pk for item in service.comparison(101)], [self.b.pk])
        with self.assertRaisesMessage(ShopError, "حداکثر سه"):
            service.change_comparison(100, "add", self.d.pk)
        with self.assertRaisesMessage(ShopError, "قابل مقایسه نیست"):
            service.change_comparison(100, "add", self.disabled.pk)
        Variant.objects.filter(pk=self.b.pk).update(status="inactive")
        self.assertEqual([item.pk for item in service.comparison(100)], [self.a.pk, self.c.pk])
        items = service.change_comparison(100, "remove", self.a.pk)
        self.assertEqual([item.pk for item in items], [self.c.pk])

    def test_comparison_converts_known_dimensions_without_guessing_ambiguous_values(self):
        self.assertEqual(service.comparison_dimensions(self.b.dimensions), "30 × 40 سانتی‌متر")
        self.assertEqual(service.comparison_dimensions(self.a.dimensions), "30 × 40 سانتی‌متر")
        self.assertEqual(service.comparison_dimensions("۰٫۴ متر"), "40 سانتی‌متر")
        self.assertEqual(service.comparison_dimensions("ابعاد متغیر"), "ابعاد متغیر")
        self.assertEqual(service.comparison_dimensions("۳۰ × ۴۰"), "۳۰ × ۴۰")

    def test_complements_are_curated_directional_ordered_and_only_orderable(self):
        for target, position in [(self.b, 2), (self.c, 1), (self.hidden, 1), (self.disabled, 1)]:
            Complement.objects.create(source=self.a.product, target=target.product, position=position)
        Variant.objects.create(product=self.b.product, code="B-V02", price=1, status="inactive")
        self.assertTrue(service.has_complements(self.a.product_id))
        items, _ = service.complements(self.a.product_id, 0)
        self.assertEqual([(item.target.code, item.min_price) for item in items], [("C", 1_400_000), ("B", 1_200_000)])
        self.assertFalse(service.has_complements(self.b.product_id))
        Product.objects.filter(pk=self.a.product_id).update(is_active=False)
        self.assertEqual(service.complements(self.a.product_id, 0)[0], [])

    def test_admin_can_validate_question_options_and_curate_complements(self):
        client = Client()
        client.force_login(self.staff)
        question = GuideQuestion.objects.get(kind="style")
        add = reverse("catalog_admin:guidance_guideoption_add")
        data = {"question": question.pk, "label": "روستایی", "budget_limit": 100, "position": 4, "enabled": "on"}
        self.assertContains(client.post(add, data), "گزینهٔ کاربرد یا سبک")
        data.update(values="روستایی\nسنتی", budget_limit="")
        self.assertEqual(client.post(add, data).status_code, 302)
        relation = reverse("catalog_admin:guidance_complement_add")
        response = client.post(relation, {
            "source": self.a.product_id, "target": self.a.product_id, "position": 1, "enabled": "on",
        })
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Complement.objects.exists())
        self.assertEqual(client.post(relation, {
            "source": self.a.product_id, "target": self.b.product_id, "position": 1, "enabled": "on",
            "explanation": "برای چیدمان پذیرایی کنار هم انتخاب شده‌اند.",
        }).status_code, 302)
        self.assertEqual(Complement.objects.get().target_id, self.b.product_id)

    def test_care_filters_drafts_and_admin_can_add_an_optional_image(self):
        self.assertEqual(len(service.care_articles(0)[0]), 4)
        client = Client()
        client.force_login(self.staff)
        png = BytesIO()
        Image.new("RGB", (5, 5)).save(png, "PNG")
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            response = client.post(reverse("catalog_admin:guidance_carearticle_add"), {
                "title": "مطلب آزمایشی", "topic": "wash", "body": "متن نمونه", "position": 1,
                "image": SimpleUploadedFile("care.png", png.getvalue(), "image/png"),
            })
            self.assertEqual(response.status_code, 302)
            draft = CareArticle.objects.get(title="مطلب آزمایشی")
            with self.assertRaisesMessage(ShopError, "در دسترس نیست"):
                service.care_article(draft.pk)
            url = reverse("guidance_care_image", args=[draft.pk])
            response = client.get(url)
            self.assertEqual(b"".join(response.streaming_content), png.getvalue())
            response.close()
            client.force_login(self.customer)
            self.assertEqual(client.get(url).status_code, 302)
            CareArticle.objects.filter(pk=draft.pk).update(published=True)
            self.assertEqual(service.care_article(draft.pk)[1][0], png.getvalue())

    def test_telegram_menu_guide_comparison_complement_care_and_support(self):
        SupportContact.objects.create(pk=1, username="tooba_fixture")
        Complement.objects.create(source=self.a.product, target=self.b.product, explanation="دیس مکمل")
        options = [
            GuideOption.objects.get(question__kind=kind, label=label).pk
            for kind, label in (("budget", "تا سه میلیون"), ("usage", "پذیرایی"), ("style", "مدرن"))
        ]
        article = CareArticle.objects.first()
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            photos = BytesIO()
            Image.new("RGB", (5, 5)).save(photos, "PNG")
            article.image.save("care.png", SimpleUploadedFile("care.png", photos.getvalue()))
            self.run_bot(options, article.pk)

    @async_to_sync
    async def run_bot(self, options, article_id):
        updates = count(1)
        dispatcher = create_dispatcher()
        user = TelegramUser(id=100, is_bot=False, first_name="Test")
        chat = Chat(id=100, type="private")

        def message(text=None):
            entities = [MessageEntity(type="bot_command", offset=0, length=6)] if text == "/start" else None
            return Message(message_id=next(updates), date=datetime.now(timezone.utc), chat=chat, from_user=user,
                           text=text, entities=entities)

        async with Bot(token="123456:offline-guidance-test") as bot:
            with patch.object(Bot, "__call__", new_callable=AsyncMock) as send:
                def latest():
                    return [row.args[0] for row in send.await_args_list if isinstance(row.args[0], SendMessage)][-1]

                async def tap(data):
                    query = CallbackQuery(id=str(next(updates)), from_user=user, chat_instance="1", message=message(), data=data)
                    await dispatcher.feed_update(bot, Update(update_id=next(updates), callback_query=query))
                    return latest()

                await dispatcher.feed_update(bot, Update(update_id=next(updates), message=message("/start")))
                menu = latest()
                support = [button for row in menu.reply_markup.inline_keyboard for button in row if button.url]
                self.assertEqual(support[0].url, "https://t.me/tooba_fixture")
                state = await tap("guide:start")
                for pk in options:
                    match = [b.callback_data for row in state.reply_markup.inline_keyboard for b in row
                             if b.callback_data and b.callback_data.startswith("guide:answer:") and b.callback_data.endswith(f":{pk}")]
                    self.assertTrue(match)
                    state = await tap(match[0])
                self.assertIn("پیشنهادهای مشاور", state.text)
                self.assertIn("مطابق پاسخ شما", state.text)
                await tap(f"guide:add:{self.a.pk}")
                self.assertIn("۳۰ × ۴۰ سانتی‌متر", (await tap(f"guide:add:{self.b.pk}")).text)
                self.assertIn("دیس مکمل", (await tap(f"guide:complement:{self.a.product_id}:0")).text)
                self.assertIn("آموزش", (await tap("guide:care:0")).text)
                self.assertIn("شستن ظروف", (await tap(f"guide:article:{article_id}")).text)
                self.assertTrue(any(isinstance(entry.args[0], SendPhoto) for entry in send.await_args_list))
