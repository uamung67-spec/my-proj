from django.contrib import admin
from django.db import transaction

from tooba.catalog.admin import CatalogModelAdmin, catalog_admin
from tooba.catalog.models import ProductCodeSequence

from .models import SupportContact


@admin.register(SupportContact, site=catalog_admin)
class SupportContactAdmin(CatalogModelAdmin):
    def has_add_permission(self, request):
        return super().has_add_permission(request) and not SupportContact.objects.exists()

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        ProductCodeSequence.lock_for_write()
        obj.pk = 1
        if change:
            obj.save(update_fields=["username"])
        else:
            SupportContact.objects.get_or_create(pk=1, defaults={"username": obj.username})
