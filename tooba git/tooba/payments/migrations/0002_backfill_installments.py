from django.db import migrations
from django.utils import timezone


def backfill_installments(apps, schema_editor):
    order_model = apps.get_model("shop", "Order")
    installment_model = apps.get_model("payments", "Installment")
    alias = schema_editor.connection.alias
    counts = {"full": 1, "two_parts": 2, "installments": 3}
    for order in order_model.objects.using(alias).filter(installments__isnull=True).iterator():
        count = counts[order.payment_method]
        part, remainder = divmod(order.total, count)
        installment_model.objects.using(alias).bulk_create([
            installment_model(
                order_id=order.pk, number=number, amount=part + (remainder if number == count else 0),
                due_on=timezone.localdate(order.created) if number == 1 else None,
            )
            for number in range(1, count + 1)
        ])


class Migration(migrations.Migration):
    dependencies = [("payments", "0001_initial"), ("shop", "0002_alter_order_status")]
    operations = [migrations.RunPython(backfill_installments, migrations.RunPython.noop)]
