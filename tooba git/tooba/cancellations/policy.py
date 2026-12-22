from django.db.models import Q

from tooba.shop.checkout import ShopError

from .models import Cancellation

BLOCKING = (Cancellation.Status.PENDING, Cancellation.Status.REFUND_PENDING, Cancellation.Status.COMPLETED)
CANCELLED = (Cancellation.Status.REFUND_PENDING, Cancellation.Status.COMPLETED)


def current(order):
    return order.cancellations.filter(status__in=BLOCKING).first()


def check_progress(order):
    case = current(order)
    if case:
        if case.status == Cancellation.Status.PENDING:
            raise ShopError("پیشروی سفارش تا بررسی درخواست لغو متوقف است.")
        raise ShopError("این سفارش لغو شده است.")


def check_review(order):
    if order.cancellations.filter(status__in=CANCELLED).exists():
        raise ShopError("پرداخت سفارش لغوشده قابل تغییر نیست.")


def allowed_queue():
    return ~Q(order__cancellations__status__in=BLOCKING)
