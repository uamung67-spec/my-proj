from django.db import migrations


def backfill_fulfillment(apps, schema_editor):
    order_model = apps.get_model("shop", "Order")
    production_model = apps.get_model("fulfillment", "Production")
    shipment_model = apps.get_model("fulfillment", "Shipment")
    alias = schema_editor.connection.alias
    for order in order_model.objects.using(alias).prefetch_related("lines").iterator(chunk_size=200):
        lines = list(order.lines.all())
        if any(line.status_at_order == "make_to_order" for line in lines):
            production_model.objects.using(alias).get_or_create(order_id=order.pk)
        for group in {line.shipment for line in lines}:
            shipment_model.objects.using(alias).get_or_create(order_id=order.pk, group=group)


class Migration(migrations.Migration):
    dependencies = [("fulfillment", "0001_initial")]
    operations = [migrations.RunPython(backfill_fulfillment, migrations.RunPython.noop)]
