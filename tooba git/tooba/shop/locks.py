from django.db import connection
from django.db.models import F


def lock_order(queryset):
    # PostgreSQL locks the row. SQLite needs a write before any reads in this transaction
    # to serialize order changes across the bot and web processes.
    if connection.vendor == "sqlite":
        queryset.update(status=F("status"))
    return queryset.select_for_update().first()
