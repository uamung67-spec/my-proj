import asyncio
import os
from contextlib import suppress

from aiogram import Bot, Dispatcher
from aiogram.client.session.aiohttp import AiohttpSession


def create_dispatcher():
    from tooba.shop.telegram import create_shop_router

    dispatcher = Dispatcher()
    dispatcher.include_router(create_shop_router())
    return dispatcher


async def main():
    token = os.environ.get("TOOBA_BOT_TOKEN")
    if not token:
        raise SystemExit("Set TOOBA_BOT_TOKEN in the process environment.")
    import django

    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tooba.settings")
    django.setup()
    from tooba.payments.notices import run_notice_worker

    dispatcher = create_dispatcher()
    proxy = os.environ.get("TOOBA_BOT_PROXY")
    session = AiohttpSession(proxy=proxy) if proxy else None
    async with Bot(token=token, session=session) as bot:
        worker = asyncio.create_task(run_notice_worker(bot))
        try:
            await dispatcher.start_polling(bot, close_bot_session=False)
        finally:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker


if __name__ == "__main__":
    asyncio.run(main())
