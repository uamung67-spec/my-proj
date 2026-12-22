from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from openpyxl import Workbook, load_workbook
from PIL import Image

from .excel import HEADERS
from .models import Category, ExcelPreview, Photo, Product, Variant


def xlsx(*rows):
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.append(HEADERS)
    for row in rows:
        worksheet.append(row)
    result = BytesIO()
    workbook.save(result)
    return SimpleUploadedFile("products.xlsx", result.getvalue())


def new_row(product="TW-0001", variant="TW-0001-V01", price=1200000, status="موجود"):
    return [product, variant, "دیس", "پذیرایی", "متوسط", "۲۰×۳۰", "گردو", "پذیرایی", "ساده", price, status,
            "https://example.com/photo.jpg"]


class CatalogTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user = get_user_model()
        cls.staff = user.objects.create_user("catalog_staff", is_staff=True)
        cls.owner = user.objects.create_superuser("catalog_owner")
        cls.customer = user.objects.create_user("catalog_customer")

    def setUp(self):
        self.client.force_login(self.staff)

    def preview(self, *rows, client=None):
        client = client or self.client
        return client.post(reverse("catalog_import"), {"workbook": xlsx(*rows)})

    def apply(self, response, client=None):
        client = client or self.client
        ticket = response.context["preview"]
        return client.post(reverse("catalog_apply", args=[ticket.pk]), follow=True)

    def test_catalog_admin_manual_creation_and_stable_codes(self):
        category_url = reverse("catalog_admin:catalog_category_add")
        self.assertEqual(self.client.post(category_url, {"name": "پذیرایی"}).status_code, 302)
        category = Category.objects.get()
        product_url = reverse("catalog_admin:catalog_product_add")
        self.assertEqual(self.client.post(product_url, {
            "name": "دیس", "category": category.pk, "is_active": "on", "code": "OVERRIDE",
        }).status_code, 302)
        product = Product.objects.get(code="TW-0001")
        variant_url = reverse("catalog_admin:catalog_variant_add")
        self.assertEqual(self.client.post(variant_url, {
            "product": product.pk, "price": "123", "status": "available", "title": "بزرگ",
        }).status_code, 302)
        variant = Variant.objects.get(code="TW-0001-V01")
        product_page = self.client.get(reverse("catalog_admin:catalog_product_change", args=[product.pk]))
        self.assertContains(product_page, "افزودن عکس")
        variant_list = reverse("catalog_admin:catalog_variant_changelist")
        self.assertContains(self.client.get(variant_list, {"product__id__exact": product.pk}), variant.code)
        change = reverse("catalog_admin:catalog_variant_change", args=[variant.pk])
        another = Product.objects.create(code="OTHER", category=category, name="بشقاب")
        self.assertEqual(self.client.post(change, {
            "product": another.pk, "code": "REPLACEMENT", "price": "456", "status": "inactive",
        }).status_code, 302)
        variant.refresh_from_db()
        self.assertEqual((variant.code, variant.product_id, variant.price), ("TW-0001-V01", product.pk, 456))
        self.assertFalse(Variant.objects.orderable().exists())
        delete_url = reverse("catalog_admin:catalog_variant_delete", args=[variant.pk])
        self.assertEqual(self.client.post(delete_url, {"post": "yes"}).status_code, 403)
        self.assertTrue(Variant.objects.filter(pk=variant.pk).exists())

    def test_owner_can_manage_catalog_and_customer_cannot(self):
        dashboard = reverse("catalog_admin:index")
        self.assertEqual(self.client.get(dashboard).status_code, 200)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(dashboard).status_code, 200)
        self.client.force_login(self.customer)
        for name in ("catalog_admin:index", "catalog_import", "catalog_template"):
            self.assertEqual(self.client.get(reverse(name)).status_code, 302)
        self.assertEqual(self.preview(new_row()).status_code, 302)
        self.assertFalse(ExcelPreview.objects.exists())

    def test_valid_preview_is_read_only_and_apply_records_shared_product(self):
        first = new_row()
        second = new_row(variant="TW-0001-V02", status="قابل تولید")
        response = self.preview(first, second)
        self.assertContains(response, "پیش‌نمایش")
        self.assertFalse(Product.objects.exists())
        self.assertFalse(Variant.objects.exists())
        result = self.apply(response)
        self.assertContains(result, "ردیف با موفقیت ثبت شد")
        self.assertEqual(Product.objects.count(), 1)
        self.assertEqual(set(Variant.objects.values_list("status", flat=True)), {"available", "make_to_order"})
        self.assertEqual(Photo.objects.get().url, "https://example.com/photo.jpg")
        self.assertFalse(ExcelPreview.objects.exists())
        self.assertEqual(self.client.post(reverse("catalog_apply", args=[response.context["preview"].pk])).status_code, 404)

    def test_blank_update_preserves_values_photos_and_identity(self):
        self.apply(self.preview(new_row()))
        product = Product.objects.get()
        variant = Variant.objects.get()
        photo = Photo.objects.get()
        change = ["TW-0001", "TW-0001-V01", None, None, None, None, None, None, None, 900000, "غیرفعال"]
        response = self.preview(change)
        self.assertContains(response, "به‌روزرسانی")
        self.apply(response)
        variant.refresh_from_db()
        self.assertEqual((variant.price, variant.material, variant.product_id), (900000, "گردو", product.pk))
        self.assertEqual(Photo.objects.get().pk, photo.pk)
        self.assertFalse(Variant.objects.orderable().exists())

    def test_duplicate_code_or_bad_price_rejects_entire_file_with_row_error(self):
        rows = [
            new_row(), new_row(variant="TW-0001-V02", price="2,000"),
            new_row(), new_row(variant="TW-0001-V03", price=0),
        ]
        response = self.preview(*rows)
        for text in ("ردیف 3", "ردیف 4", "ردیف 5", "تکراری"):
            self.assertContains(response, text)
        self.assertNotContains(response, "تأیید و ثبت")
        self.assertFalse(Product.objects.exists())
        self.assertFalse(ExcelPreview.objects.exists())

    def test_new_variant_requires_price_and_status_and_new_product_requires_name_and_category(self):
        response = self.preview(["P-1", "V-1"])
        self.assertContains(response, "نام و دسته")
        self.assertContains(response, "قیمت و وضعیت")
        self.assertFalse(ExcelPreview.objects.exists())

    def test_formula_and_non_https_photo_are_rejected(self):
        row = new_row(price="=1+2")
        row[11] = "http://example.com/photo.jpg"
        response = self.preview(row)
        self.assertContains(response, "فرمول")
        self.assertContains(response, "HTTPS")
        self.assertFalse(ExcelPreview.objects.exists())

    def test_invalid_workbook_and_inconsistent_product_data(self):
        invalid = self.client.post(reverse("catalog_import"), {
            "workbook": SimpleUploadedFile("products.xlsx", b"not an excel workbook"),
        })
        self.assertContains(invalid, "معتبر و قابل خواندن نیست")
        second = new_row(variant="TW-0001-V02")
        second[2] = "کاسه"
        self.assertContains(self.preview(new_row(), second), "سازگار نیست")
        self.assertFalse(ExcelPreview.objects.exists())

    def test_apply_rejects_stale_preview_and_other_operator(self):
        self.apply(self.preview(new_row()))
        proposed = new_row(price=2000000)
        response = self.preview(proposed)
        other = Client()
        other.force_login(self.owner)
        self.assertEqual(other.post(reverse("catalog_apply", args=[response.context["preview"].pk])).status_code, 404)
        Variant.objects.update(price=1300000)
        self.assertContains(self.apply(response), "کاتالوگ پس از پیش‌نمایش تغییر کرده است")
        self.assertEqual(Variant.objects.get().price, 1300000)

    def test_late_write_failure_rolls_back_before_product_is_saved(self):
        response = self.preview(new_row())
        with patch("tooba.catalog.excel.Variant.objects.update_or_create", side_effect=IntegrityError):
            self.assertContains(self.apply(response), "ثبت کامل انجام نشد")
        self.assertFalse(Category.objects.exists())
        self.assertFalse(Product.objects.exists())

    def test_download_template_matches_parser_and_bulk_import_handles_120_models(self):
        template = self.client.get(reverse("catalog_template"))
        self.assertEqual(template.status_code, 200)
        workbook = load_workbook(BytesIO(template.content))
        self.assertEqual(tuple(cell.value for cell in workbook.worksheets[0][1]), HEADERS)
        workbook.close()
        rows = [new_row(f"TW-{i:04d}", f"TW-{i:04d}-V01") for i in range(1, 121)]
        response = self.preview(*rows)
        self.assertEqual(len(response.context["plan"].preview), 120)
        self.apply(response)
        self.assertEqual((Product.objects.count(), Variant.objects.count()), (120, 120))

    def test_uploaded_photo_is_private_and_keeps_verified_type(self):
        self.apply(self.preview(new_row()))
        product = Product.objects.get()
        png = BytesIO()
        Image.new("RGB", (4, 4)).save(png, format="PNG")
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            add = reverse("catalog_admin:catalog_photo_add")
            response = self.client.post(add, {
                "product": product.pk, "position": 2,
                "file": SimpleUploadedFile("misleading.jpg", png.getvalue(), "image/jpeg"),
            })
            self.assertEqual(response.status_code, 302)
            photo = Photo.objects.get(position=2)
            self.assertTrue(photo.file.name.endswith(".png"))
            url = reverse("catalog_photo", args=[photo.pk])
            response = self.client.get(url)
            self.assertEqual(response["Content-Type"], "image/png")
            self.assertEqual(b"".join(response.streaming_content), png.getvalue())
            response.close()
            visitor = Client()
            visitor.force_login(self.customer)
            self.assertEqual(visitor.get(url).status_code, 302)
            remove = reverse("catalog_admin:catalog_photo_delete", args=[photo.pk])
            self.assertEqual(self.client.post(remove, {"post": "yes"}).status_code, 302)
            self.assertFalse(Photo.objects.filter(pk=photo.pk).exists())
            self.assertEqual(self.client.get(url).status_code, 404)
