from django.contrib import admin
from django.db import transaction

from tooba.catalog.admin import CatalogModelAdmin, catalog_admin
from tooba.catalog.models import ProductCodeSequence

from .models import ReminderSchedule


@admin.register(ReminderSchedule, site=catalog_admin)
class ReminderScheduleAdmin(CatalogModelAdmin):
    def has_add_permission(self, request):
        return super().has_add_permission(request) and not ReminderSchedule.objects.exists()

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        ProductCodeSequence.lock_for_write()
        obj.pk = 1
        if change:
            obj.save(update_fields=["send_at"])
        else:
            ReminderSchedule.objects.get_or_create(pk=1, defaults={"send_at": obj.send_at})
