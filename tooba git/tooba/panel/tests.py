from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

from aiogram import Bot
from aiogram.types import Chat, Message, MessageEntity, Update, User as TelegramUser
from django.contrib.admin.models import ADDITION, CHANGE, LogEntry
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from tooba.bot import create_dispatcher

User = get_user_model()
PASSWORD = "test-only!stage-2-pass-83"


class PanelAccessTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_superuser("owner", password=PASSWORD)
        cls.operator = User.objects.create_user("operator", password=PASSWORD, is_staff=True)
        cls.customer = User.objects.create_user("customer", password=PASSWORD)

    def sign_in(self, username, password=PASSWORD, client=None):
        return (self.client if client is None else client).post(reverse("login"), {
            "username": username,
            "password": password,
        })

    def test_anonymous_dashboard_redirects_to_login(self):
        response = self.client.get(reverse("dashboard"))
        self.assertRedirects(response, "/login/?next=/")

    def test_owner_can_sign_in_and_see_operator_management(self):
        self.assertRedirects(self.sign_in("owner"), reverse("dashboard"))
        self.assertContains(self.client.get(reverse("dashboard")), "مدیریت ادمین‌ها")
        self.assertContains(self.client.get(reverse("operators")), "operator")

    def test_incorrect_password_cannot_sign_in(self):
        self.assertEqual(self.sign_in("owner", "incorrect").status_code, 200)
        self.assertNotIn("_auth_user_id", self.client.session)

    def test_customer_cannot_enter_panel_even_with_a_valid_authentication_session(self):
        self.assertEqual(self.sign_in("customer").status_code, 200)
        self.assertNotIn("_auth_user_id", self.client.session)
        self.client.force_login(self.customer)
        self.assertEqual(self.client.get(reverse("dashboard")).status_code, 403)
        self.assertEqual(self.client.get(reverse("operators")).status_code, 403)

    def test_operator_can_enter_panel_but_cannot_manage_accounts(self):
        self.assertRedirects(self.sign_in("operator"), reverse("dashboard"))
        self.assertNotContains(self.client.get(reverse("dashboard")), "مدیریت ادمین‌ها")
        self.assertEqual(self.client.get(reverse("operators")).status_code, 403)
        self.assertEqual(self.client.post(reverse("operators"), {"username": "new"}).status_code, 403)
        revoke = reverse("revoke_operator", args=[self.operator.pk])
        self.assertEqual(self.client.post(revoke).status_code, 403)

    def test_owner_creates_an_operator_without_granting_owner_access(self):
        self.sign_in("owner")
        response = self.client.post(reverse("operators"), {
            "username": "second_operator",
            "password1": PASSWORD,
            "password2": PASSWORD,
            "is_superuser": "true",
        })
        self.assertRedirects(response, reverse("operators"))
        new_operator = User.objects.get(username="second_operator")
        self.assertTrue(new_operator.is_staff)
        self.assertFalse(new_operator.is_superuser)
        self.assertTrue(LogEntry.objects.filter(action_flag=ADDITION, user=self.owner).exists())
        new_client = Client()
        self.assertRedirects(self.sign_in("second_operator", client=new_client), reverse("dashboard"))
        self.assertEqual(new_client.get(reverse("operators")).status_code, 403)

    def test_owner_cannot_revoke_owner_or_customer_from_operator_page(self):
        self.sign_in("owner")
        for account in (self.owner, self.customer):
            self.assertEqual(self.client.post(reverse("revoke_operator", args=[account.pk])).status_code, 404)

    def test_revocation_cuts_off_two_open_sessions_and_future_login(self):
        clients = (Client(), Client())
        for operator_client in clients:
            self.sign_in("operator", client=operator_client)
            self.assertEqual(operator_client.get(reverse("dashboard")).status_code, 200)
        self.sign_in("owner")
        revoke = reverse("revoke_operator", args=[self.operator.pk])
        self.assertEqual(self.client.get(revoke).status_code, 405)
        self.assertRedirects(self.client.post(revoke), reverse("operators"))
        self.assertRedirects(self.client.post(revoke), reverse("operators"))
        self.assertEqual(LogEntry.objects.filter(action_flag=CHANGE, user=self.owner).count(), 1)
        for operator_client in clients:
            self.assertRedirects(operator_client.get(reverse("dashboard")), "/login/?next=/")
            self.assertNotIn("_auth_user_id", operator_client.session)
        self.sign_in("operator", client=clients[0])
        self.assertNotIn("_auth_user_id", clients[0].session)

    def test_revocation_requires_csrf_token(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.owner)
        revoke = reverse("revoke_operator", args=[self.operator.pk])
        self.assertEqual(client.post(revoke).status_code, 403)
        self.operator.refresh_from_db()
        self.assertTrue(self.operator.is_active)

    def test_logout_ends_authenticated_session(self):
        self.sign_in("owner")
        self.assertRedirects(self.client.post(reverse("logout")), reverse("login"))
        self.assertRedirects(self.client.get(reverse("dashboard")), "/login/?next=/")


class BotEntryTests(TestCase):
    async def test_start_dispatches_a_persian_welcome_without_network(self):
        dispatcher = create_dispatcher()
        update = Update(update_id=1, message=Message(
            message_id=1,
            date=datetime.now(timezone.utc),
            chat=Chat(id=100, type="private"),
            from_user=TelegramUser(id=100, is_bot=False, first_name="Test"),
            text="/start",
            entities=[MessageEntity(type="bot_command", offset=0, length=6)],
        ))
        async with Bot(token="123456:dummy-token-for-offline-test") as bot:
            with patch.object(Bot, "__call__", new_callable=AsyncMock) as send:
                await dispatcher.feed_update(bot, update)
        request = send.await_args.args[0]
        self.assertEqual(request.chat_id, 100)
        self.assertEqual(request.text, "به طوبی وود خوش آمدید.")
