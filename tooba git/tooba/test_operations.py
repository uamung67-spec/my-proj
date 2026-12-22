import subprocess
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from asgiref.sync import async_to_sync
from django.db import DatabaseError
from django.test import SimpleTestCase, TestCase, override_settings

from . import operations


class HealthTests(TestCase):
    def test_readiness_success_is_not_cached_and_does_not_require_login(self):
        response = self.client.get("/healthz/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(self.client.post("/healthz/").status_code, 405)

    def test_readiness_reports_unavailable_without_exposing_database_details(self):
        with patch("tooba.health.connection.cursor", side_effect=DatabaseError("private backend error")):
            response = self.client.get("/healthz/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable"})


class DeploymentToolTests(SimpleTestCase):
    def test_atomic_backup_collects_media_without_password_in_command_line(self):
        with TemporaryDirectory() as location:
            path = Path(location)
            media = path / "media"
            output = path / "backup"
            media.mkdir()
            output.mkdir()
            (media / "synthetic-photo.jpg").write_bytes(b"fixture")
            database = SimpleNamespace(vendor="postgresql", settings_dict={
                "HOST": "localhost", "PORT": "5432", "USER": "fake", "PASSWORD": "test-password", "NAME": "fake",
            })

            def pg_dump(arguments, **kwargs):
                self.assertNotIn("test-password", arguments)
                self.assertEqual(kwargs["env"]["PGPASSWORD"], "test-password")
                Path(arguments[arguments.index("--file") + 1]).write_bytes(b"fake postgres archive")

            with override_settings(MEDIA_ROOT=media), patch.object(operations, "connections", {"default": database}):
                with patch.object(operations.subprocess, "run", side_effect=pg_dump):
                    folder = operations.make_backup(output)
                with patch.object(operations.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "pg_dump")):
                    with self.assertRaises(subprocess.CalledProcessError):
                        operations.make_backup(output)
                with self.assertRaisesMessage(RuntimeError, "separate"):
                    operations.make_backup(media)
            self.assertEqual(list(output.iterdir()), [folder])
            self.assertTrue((folder / "database.dump").is_file())
            with tarfile.open(folder / "media.tar.gz") as archive:
                self.assertEqual(archive.extractfile("media/synthetic-photo.jpg").read(), b"fixture")

    def test_telegram_preflight_never_removes_an_existing_webhook(self):
        bot = AsyncMock()
        bot.__aenter__.return_value = bot
        bot.get_me.return_value = SimpleNamespace(username="tooba_fixture_bot")
        bot.get_webhook_info.return_value = SimpleNamespace(url="https://fixture.invalid")
        with patch.dict(operations.os.environ, {"TOOBA_BOT_TOKEN": "123456:test-only"}), patch("aiogram.Bot", return_value=bot):
            with self.assertRaisesMessage(RuntimeError, "webhook configured"):
                async_to_sync(operations.telegram_readiness)()
        bot.delete_webhook.assert_not_awaited()
