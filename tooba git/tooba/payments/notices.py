import asyncio
import logging
from time import monotonic
from datetime import timedelta

from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramNetworkError, TelegramRetryAfter, TelegramServerError
from asgiref.sync import sync_to_async
from django.db import DatabaseError
from django.db.models import F
from django.utils import timezone

from .models import PaymentNotice

logger = logging.getLogger(__name__)


def claim_notice():
    now = timezone.now()
    due = PaymentNotice.objects.filter(available_at__lte=now, sent_at=None, stopped_at=None)
    notice = due.select_related("order").order_by("available_at", "pk").first()
    if not notice:
        return None
    lease = now + timedelta(minutes=2)
    if due.filter(pk=notice.pk).update(available_at=lease, attempts=F("attempts") + 1):
        notice.attempts += 1
        notice.available_at = lease
        return notice
    return None


def finish_notice(notice, *, retry_seconds=None, stopped=False):
    current_claim = PaymentNotice.objects.filter(pk=notice.pk, available_at=notice.available_at,
                                                attempts=notice.attempts, sent_at=None, stopped_at=None)
    now = timezone.now()
    if stopped:
        current_claim.update(stopped_at=now)
    elif retry_seconds is not None:
        current_claim.update(available_at=now + timedelta(seconds=retry_seconds))
    else:
        current_claim.update(sent_at=now)


async def deliver_next(bot):
    from tooba.fulfillment.reminders import should_deliver

    notice = await sync_to_async(claim_notice)()
    if not notice:
        return False
    finish = sync_to_async(finish_notice)
    if not await sync_to_async(should_deliver)(notice):
        await finish(notice, stopped=True)
        return True
    try:
        await asyncio.wait_for(bot.send_message(notice.order.telegram_id, notice.text), timeout=40)
    except TelegramRetryAfter as error:
        await finish(notice, retry_seconds=max(1, error.retry_after))
    except (TelegramForbiddenError, TelegramBadRequest):
        await finish(notice, stopped=True)
    except (TelegramNetworkError, TelegramServerError, TimeoutError):
        await finish(notice, retry_seconds=min(900, 15 * 2 ** min(notice.attempts, 6)))
    else:
        await finish(notice)
    return True


async def run_notice_worker(bot):
    from tooba.fulfillment.reminders import schedule_reminders

    next_scan = 0.0
    while True:
        try:
            now = monotonic()
            if now >= next_scan:
                await sync_to_async(schedule_reminders)()
                next_scan = now + 60
            handled = await deliver_next(bot)
        except DatabaseError as error:
            logger.warning("Payment notice database unavailable (%s).", type(error).__name__)
            handled = False
        if not handled:
            await asyncio.sleep(5)
