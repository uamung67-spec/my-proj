"""Server preflight and private PostgreSQL/media snapshots."""

import argparse
import asyncio
import os
import subprocess
import sys
import tarfile
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from django.conf import settings
from django.db import DatabaseError, connections
from django.db.migrations.executor import MigrationExecutor


def readiness():
    connection = connections["default"]
    executor = MigrationExecutor(connection)
    targets = executor.loader.graph.leaf_nodes()
    if executor.migration_plan(targets):
        raise RuntimeError("Apply pending database migrations before rollout.")
    if not Path(settings.MEDIA_ROOT).is_dir() or not os.access(settings.MEDIA_ROOT, os.W_OK):
        raise RuntimeError("The media directory is missing or unwritable.")
    if not (Path(settings.STATIC_ROOT) / "admin/css/base.css").is_file():
        raise RuntimeError("Run collectstatic before rollout.")
    print("Database schema, media directory and panel assets are ready.")


async def telegram_readiness():
    from aiogram import Bot
    from aiogram.client.session.aiohttp import AiohttpSession
    from aiogram.exceptions import TelegramAPIError
    from aiogram.utils.token import TokenValidationError

    token = os.environ.get("TOOBA_BOT_TOKEN")
    if not token:
        raise RuntimeError("Set TOOBA_BOT_TOKEN in the service environment.")
    try:
        proxy = os.environ.get("TOOBA_BOT_PROXY")
        session = AiohttpSession(proxy=proxy) if proxy else None
        async with Bot(token=token, session=session) as bot:
            identity = await asyncio.wait_for(bot.get_me(), timeout=20)
            webhook = await asyncio.wait_for(bot.get_webhook_info(), timeout=20)
    except (TelegramAPIError, TokenValidationError, TimeoutError) as error:
        raise RuntimeError(f"Telegram check failed ({type(error).__name__}).") from None
    if webhook.url:
        raise RuntimeError("This bot has a webhook configured. Review it before starting polling.")
    print(f"Telegram identity verified: @{identity.username}")


def make_backup(directory):
    connection = connections["default"]
    if connection.vendor != "postgresql":
        raise RuntimeError("The operational backup command requires PostgreSQL.")
    backup_root = Path(directory).resolve(strict=True)
    media_root = Path(settings.MEDIA_ROOT).resolve(strict=True)
    if not backup_root.is_dir() or not media_root.is_dir():
        raise RuntimeError("Backup and media paths must be existing directories.")
    if backup_root.is_relative_to(media_root) or media_root.is_relative_to(backup_root):
        raise RuntimeError("Backup and media paths must be separate directory trees.")
    database = connection.settings_dict
    environment = {**os.environ}
    for key, field in (
        ("PGHOST", "HOST"), ("PGPORT", "PORT"), ("PGUSER", "USER"),
        ("PGPASSWORD", "PASSWORD"), ("PGDATABASE", "NAME"),
    ):
        if database.get(field):
            environment[key] = str(database[field])
        else:
            environment.pop(key, None)
    name = datetime.now(timezone.utc).strftime("tooba-%Y%m%d-%H%M%SZ") + "-" + uuid4().hex[:8]
    with TemporaryDirectory(dir=backup_root, prefix=".pending-") as scratch:
        staging = Path(scratch) / name
        staging.mkdir(mode=0o700)
        dump = staging / "database.dump"
        subprocess.run(
            ["pg_dump", "--no-password", "--format=custom", "--file", str(dump)],
            check=True, env=environment, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )
        if not dump.is_file() or not dump.stat().st_size:
            raise RuntimeError("pg_dump produced no usable file.")
        with tarfile.open(staging / "media.tar.gz", "w:gz") as archive:
            archive.add(media_root, arcname="media")
        final = backup_root / name
        staging.rename(final)
    return final


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("check")
    check.add_argument("--telegram", action="store_true")
    backup = commands.add_parser("backup")
    backup.add_argument("directory")
    args = parser.parse_args()
    import django

    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tooba.settings")
    django.setup()
    try:
        if args.command == "check":
            readiness()
            if args.telegram:
                asyncio.run(telegram_readiness())
        else:
            print(f"Backup complete: {make_backup(args.directory)}")
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (OSError, DatabaseError, subprocess.CalledProcessError) as error:
        print(f"Operation failed ({type(error).__name__}); verify the service configuration locally.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
