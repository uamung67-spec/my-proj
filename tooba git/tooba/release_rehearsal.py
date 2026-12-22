"""Exercise backup/recovery using synthetic data in an isolated local database."""

import hashlib
import json
import os
import random
import secrets
import shutil
import sqlite3
import subprocess
import sys
from contextlib import closing
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter


def _fixture():
    from django.contrib.auth import get_user_model
    from django.core.files.base import ContentFile
    from django.test import Client
    from PIL import Image

    from tooba.cancellations import service as cancellations
    from tooba.catalog.models import Category, Photo, Product, Variant
    from tooba.fulfillment import service as fulfillment
    from tooba.payments import service as payments
    from tooba.payments.models import PaymentDestination
    from tooba.shop import checkout, manual
    from tooba.shop.models import SalesSettings

    owner = get_user_model().objects.create_superuser("restore-owner")
    operator = get_user_model().objects.create_user("restore-operator", is_staff=True)
    shop = Client()
    shop.force_login(operator)
    SalesSettings.objects.create(pk=1, shipping_tariff=200_000, installment_rate="10")
    PaymentDestination.objects.create(pk=1, card_number="0000000000000000", account_name="Synthetic restore test")
    category = Category.objects.create(name="دادهٔ آزمون")
    media_started = perf_counter()
    for number in range(1, 121):
        product = Product.objects.create(category=category, name=f"دیس آزمایشی {number}", code=f"RC-{number:04d}")
        variant = Variant.objects.create(product=product, code=f"{product.code}-V01", status="make_to_order",
                                         usage="پذیرایی", style="ساده", price=1_000_000)
        pixels = random.Random(number).randbytes(640 * 640 * 3)
        source = Image.frombytes("RGB", (640, 640), pixels)
        buffer = BytesIO()
        source.save(buffer, "JPEG", quality=80)
        photo = Photo(product=product, position=1)
        photo.file.save("fixture.jpg", ContentFile(buffer.getvalue()))
    timings = {"catalog_seed_s": round(perf_counter() - media_started, 3)}

    contact = {"name": "خریدار آزمایشی", "phone": "09123456789", "province": "تهران", "city": "تهران",
               "address": "نشانی ساختگی", "postcode": ""}
    draft = manual.preview(operator, {
        "channel": "phone", "delivery": "together", "payment_method": "two_parts",
        "contact": contact, "items": [{"variant": variant.pk, "quantity": 1}],
    })
    manual_order, _ = manual.confirm(operator, draft.pk)
    evidence = BytesIO()
    Image.new("RGB", (5, 5), "red").save(evidence, "PNG")
    payments.upload_manual_receipt(manual_order.pk, operator, evidence.getvalue())
    receipt = manual_order.installments.first().receipts.get()
    payments.review(receipt.pk, operator, "approve")
    fulfillment.advance_production(manual_order.pk, operator, "start")

    checkout.change_cart(100, variant.pk, "add")
    checkout.begin_checkout(100)
    for name in checkout.CONTACT_STEPS:
        checkout.submit_text(100, contact[name])
    quote = checkout.select_payment(100, "full")
    order, _ = checkout.confirm_order(100, quote["token"])
    payments.begin_receipt(100, order.pk)
    evidence = BytesIO()
    Image.new("RGB", (5, 5), "blue").save(evidence, "PNG")
    payments.save_receipt(100, payments.receipt_target(100), 1, "restore-fixture", evidence.getvalue())
    payments.review(order.installments.first().receipts.get().pk, operator, "approve")
    _, cancel_quote = cancellations.preview(100, order.pk)
    case, _ = cancellations.request_cancellation(100, cancel_quote.pk)
    cancellations.review(case.pk, owner, "approve")
    evidence = BytesIO()
    Image.new("RGB", (5, 5), "green").save(evidence, "PNG")
    cancellations.record_refund(case.pk, operator, order.total, "RESTORE-FIXTURE", evidence.getvalue())
    checkout.begin_search(100)
    checkout.submit_text(100, "دیس")
    checkout.change_cart(100, variant.pk, "add")
    return {"snapshot": _snapshot(), "timings": timings}


def _snapshot():
    from django.contrib.auth import get_user_model
    from django.contrib.sessions.models import Session
    from django.test import Client

    from tooba.cancellations.models import Refund
    from tooba.catalog.models import Photo, Product
    from tooba.fulfillment.models import FulfillmentEvent
    from tooba.payments.models import LedgerEntry, PaymentNotice, Receipt
    from tooba.shop import catalog, checkout
    from tooba.shop.models import Order

    assets = hashlib.sha256()
    size = 0
    photos = Photo.objects.order_by("pk")
    for photo in photos:
        with photo.file.open("rb") as payload:
            content = payload.read()
        assets.update(hashlib.sha256(content).digest())
        size += len(content)
    session = Session.objects.get()
    client = Client()
    client.cookies["sessionid"] = session.session_key
    assert client.get("/").status_code == 200
    started = perf_counter()
    for _ in range(20):
        _, rows, has_more = catalog.search(100, 0)
        assert len(rows) == 8 and has_more
    search20_s = round(perf_counter() - started, 3)
    return {
        "products": Product.objects.count(), "photos": photos.count(), "photo_bytes": size, "photo_digest": assets.hexdigest(),
        "staff": get_user_model().objects.filter(is_staff=True).count(),
        "orders": Order.objects.order_by("created").count(),
        "manual_order_total": Order.objects.get(channel="phone").total,
        "cart_quantity": checkout.cart_rows(100)[0].quantity,
        "receipts": [hashlib.sha256(blob).hexdigest() for blob in Receipt.objects.order_by("pk").values_list("image", flat=True)],
        "refund": list(Refund.objects.values_list("amount", flat=True)),
        "entries": LedgerEntry.objects.count(), "events": FulfillmentEvent.objects.count(),
        "queued_notices": PaymentNotice.objects.filter(sent_at=None).count(),
        "search20_s": search20_s,
    }


def _child(mode, directory):
    path = Path(directory).resolve()
    if not (path.parent / ".tooba-rehearsal").is_file():
        raise SystemExit("The recovery rehearsal requires its isolated working directory.")
    os.environ["TOOBA_LOCAL"] = "1"
    os.environ["TOOBA_LOCAL_DB"] = str(path / "test.sqlite3")
    os.environ["TOOBA_MEDIA_ROOT"] = str(path / "media")
    os.environ["DJANGO_SETTINGS_MODULE"] = "tooba.settings"
    import django

    django.setup()
    if mode == "seed":
        from django.core.management import call_command

        call_command("migrate", verbosity=0, interactive=False)
        result = _fixture()
    else:
        result = {"snapshot": _snapshot()}
    print(json.dumps(result, ensure_ascii=True))


def run():
    if len(sys.argv) == 3 and sys.argv[1] in ("seed", "verify"):
        return _child(sys.argv[1], sys.argv[2])
    if len(sys.argv) != 1:
        raise SystemExit("Usage: python -m tooba.release_rehearsal")
    with TemporaryDirectory(prefix="tooba-stage09-") as temporary:
        root = Path(temporary)
        (root / ".tooba-rehearsal").touch()
        source, backup, restored = (root / name for name in ("source", "backup", "restored"))
        for directory in (source, backup, restored):
            directory.mkdir()
        env = {**os.environ, "TOOBA_SECRET_KEY": secrets.token_urlsafe(64)}

        def child(mode, directory):
            return json.loads(subprocess.check_output(
                [sys.executable, "-m", "tooba.release_rehearsal", mode, str(directory)], env=env, text=True,
            ))

        baseline = child("seed", source)
        started = perf_counter()
        with closing(sqlite3.connect(source / "test.sqlite3")) as active, closing(
            sqlite3.connect(backup / "snapshot.sqlite3"),
        ) as target:
            active.backup(target)
        shutil.copytree(source / "media", backup / "media")
        backup_s = round(perf_counter() - started, 3)
        shutil.copy2(backup / "snapshot.sqlite3", restored / "test.sqlite3")
        shutil.copytree(backup / "media", restored / "media")
        recovered = child("verify", restored)["snapshot"]
        original = baseline["snapshot"]
        assert {k: v for k, v in original.items() if k != "search20_s"} == {
            k: v for k, v in recovered.items() if k != "search20_s"
        }
        print(json.dumps({
            "restored": True, "products": recovered["products"], "images": recovered["photos"],
            "image_bytes": recovered["photo_bytes"], "orders": recovered["orders"], "ledger_entries": recovered["entries"],
            "sessions_checked": 1, "refunds_checked": len(recovered["refund"]),
            "backup_seconds": backup_s, "search_20_seconds": recovered["search20_s"],
        }))


if __name__ == "__main__":
    run()
