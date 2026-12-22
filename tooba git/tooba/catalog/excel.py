import hashlib
import json
from dataclasses import dataclass, field
from io import BytesIO
from zipfile import BadZipFile, ZipFile

from defusedxml.common import DefusedXmlException
from django.core.exceptions import ValidationError
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils.exceptions import InvalidFileException

from .models import MAX_PRICE, Category, Photo, Product, Variant, validate_code, validate_photo_url

HEADERS = (
    "کد_محصول", "کد_تنوع", "نام", "دسته", "شرح_تنوع", "ابعاد", "جنس", "کاربرد",
    "سبک", "قیمت_تومان", "وضعیت", "لینک_عکس_۱", "لینک_عکس_۲", "توضیحات", "نگهداری",
)
PRODUCT_FIELDS = {"نام": "name", "دسته": "category", "توضیحات": "description", "نگهداری": "care"}
VARIANT_FIELDS = {
    "شرح_تنوع": "title", "ابعاد": "dimensions", "جنس": "material",
    "کاربرد": "usage", "سبک": "style", "قیمت_تومان": "price", "وضعیت": "status",
}
PHOTO_FIELDS = {"لینک_عکس_۱": 1, "لینک_عکس_۲": 2}
STATUS_CODES = {str(label): code for code, label in Variant.Status.choices}
MAX_FILE_SIZE = 2 * 1024 * 1024
MAX_ROWS = 500


def template_bytes():
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "محصولات"
    sheet.sheet_view.rightToLeft = True
    sheet.freeze_panes = "C2"
    sheet.append(HEADERS)
    for cell in sheet[1]:
        sheet.column_dimensions[cell.column_letter].width = 21
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="593C29")
    guide = workbook.create_sheet("راهنما")
    guide.sheet_view.rightToLeft = True
    guide.column_dimensions["A"].width = 100
    for line in (
        "در برگه محصولات، هر ردیف یک تنوع قابل فروش است.",
        "برای محصول جدید، کد محصول، کد تنوع، نام، دسته، قیمت و وضعیت را وارد کنید.",
        "وضعیت: موجود، قابل تولید یا غیرفعال. قیمت: عدد صحیح مثبت به تومان.",
        "برای به‌روزرسانی از کدهای قبلی استفاده کنید. خانه خالی مقدار قبلی را حفظ می‌کند.",
        "کدها با حروف بزرگ لاتین، عدد و خط تیره نوشته می‌شوند. مثال: TW-0001-V01",
        "برای یک محصول با چند تنوع، نام، دسته، توضیحات و لینک هر جایگاه تصویر باید سازگار باشند.",
        "عکس اختیاری است. لینک HTTPS یا بارگذاری جدا در پنل را استفاده کنید.",
        "این قالب به صورت xlsx و بدون فرمول ذخیره شود. سقف هر نوبت ۵۰۰ ردیف است.",
    ):
        guide.append([line])
    stream = BytesIO()
    workbook.save(stream)
    return stream.getvalue()


def read_rows(content):
    if len(content) > MAX_FILE_SIZE:
        raise ValidationError("فایل باید حداکثر ۲ مگابایت باشد.")
    try:
        with ZipFile(BytesIO(content)) as archive:
            members = archive.infolist()
            if len(members) > 150 or sum(item.file_size for item in members) > 16 * 1024 * 1024:
                raise ValidationError("حجم محتوای بازشدهٔ اکسل از حد مجاز بیشتر است.")
        workbook = load_workbook(BytesIO(content), read_only=True, keep_links=False)
        try:
            sheet = workbook.worksheets[0]
            if (sheet.max_row or 0) > MAX_ROWS + 1 or (sheet.max_column or 0) > len(HEADERS):
                raise ValidationError("تعداد ردیف‌ها یا ستون‌ها از حد قالب بیشتر است.")
            sheet.reset_dimensions()
            rows = []
            for number, cells in enumerate(sheet.iter_rows(max_col=len(HEADERS) + 1), 1):
                if number > MAX_ROWS + 1:
                    raise ValidationError("حداکثر ۵۰۰ ردیف محصول در هر فایل پذیرفته می‌شود.")
                values = [cell.value.strip() if isinstance(cell.value, str) else cell.value for cell in cells]
                if number == 1:
                    if tuple(values[:-1]) != HEADERS or values[-1] is not None:
                        raise ValidationError("سرستون‌ها با قالب تطابق ندارند. قالب جدید را دانلود کنید.")
                    continue
                if any(value not in (None, "") for value in values):
                    has_invalid_cell = values[-1] is not None or any(
                        cell.data_type in ("f", "e") for cell in cells
                    )
                    rows.append((number, dict(zip(HEADERS, values)), has_invalid_cell))
            if not rows:
                raise ValidationError("فایل هیچ ردیف محصولی ندارد.")
            return rows
        finally:
            workbook.close()
    except (BadZipFile, InvalidFileException, DefusedXmlException, KeyError, ValueError,
            IndexError, TypeError, SyntaxError, OSError, RuntimeError) as exc:
        raise ValidationError("فایل xlsx معتبر و قابل خواندن نیست.") from exc


@dataclass
class Plan:
    products: dict = field(default_factory=dict)
    variants: dict = field(default_factory=dict)
    photos: dict = field(default_factory=dict)
    previous: dict = field(default_factory=dict)
    preview: list = field(default_factory=list)
    errors: list = field(default_factory=list)

    def fingerprint(self):
        snapshot = [self.previous, self.products, self.variants, self.photos]
        return hashlib.sha256(json.dumps(snapshot, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def clean_row(values):
    errors = []
    for heading in ("کد_محصول", "کد_تنوع"):
        value = values[heading]
        try:
            if not isinstance(value, str):
                raise ValidationError("کد الزامی است.")
            validate_code(value)
        except ValidationError as error:
            errors.append(f"{heading}: {error.messages[0]}")
    for heading, model_field in {**PRODUCT_FIELDS, **VARIANT_FIELDS}.items():
        value = values[heading]
        if value in (None, ""):
            continue
        if model_field == "price":
            if type(value) not in (int, float) or not 1 <= value <= MAX_PRICE or int(value) != value:
                errors.append("قیمت باید عدد صحیح مثبت به تومان باشد.")
            else:
                values[heading] = int(value)
        elif model_field == "status":
            if not isinstance(value, str) or value not in STATUS_CODES:
                errors.append("وضعیت باید موجود، قابل تولید یا غیرفعال باشد.")
            else:
                values[heading] = STATUS_CODES[value]
        else:
            model = Product if heading in PRODUCT_FIELDS else Variant
            max_length = 120 if model_field == "category" else model._meta.get_field(model_field).max_length
            if not isinstance(value, str) or len(value) > max_length:
                errors.append(f"{heading} باید متن با حداکثر {max_length} نویسه باشد.")
    for heading in PHOTO_FIELDS:
        value = values[heading]
        if value not in (None, ""):
            try:
                if not isinstance(value, str) or len(value) > 1000:
                    raise ValidationError("لینک نامعتبر است.")
                validate_photo_url(value)
            except ValidationError:
                errors.append(f"{heading} باید یک لینک HTTPS معتبر باشد.")
    return errors


def nonempty(values, fields):
    return {column: values[heading] for heading, column in fields.items() if values[heading] not in (None, "")}


def merge_shared(group, key, value, number, errors):
    if key in group and group[key] != value:
        errors.append(f"ردیف {number}: مقادیر مشترک محصول یا جایگاه عکس با ردیف دیگر سازگار نیست.")
    else:
        group[key] = value


def build_plan(content):
    plan = Plan()
    rows = read_rows(content)
    prepared = []
    seen = set()
    for number, values, has_invalid_cell in rows:
        issues = clean_row(values)
        if has_invalid_cell:
            issues.append("فرمول، مقدار خطا یا ستون اضافی پذیرفته نمی‌شود.")
        if issues:
            plan.errors.extend(f"ردیف {number}: {issue}" for issue in issues)
            continue
        sku = values["کد_تنوع"]
        if sku in seen:
            plan.errors.append(f"ردیف {number}: کد تنوع {sku} تکراری است.")
            continue
        seen.add(sku)
        prepared.append((number, values))

    product_codes = {values["کد_محصول"] for _, values in prepared}
    products = {
        p.code: p for p in Product.objects.filter(code__in=product_codes)
        .select_related("category").prefetch_related("photos")
    }
    variants = {
        v.code: v for v in Variant.objects.filter(code__in=seen).select_related("product")
    }
    first_row = {}
    for number, values in prepared:
        product_code, sku = values["کد_محصول"], values["کد_تنوع"]
        first_row.setdefault(product_code, number)
        product = products.get(product_code)
        variant = variants.get(sku)
        if variant and variant.product.code != product_code:
            plan.errors.append(f"ردیف {number}: کد {sku} متعلق به محصول دیگری است.")
            continue
        shared = plan.products.setdefault(product_code, {})
        for key, value in nonempty(values, PRODUCT_FIELDS).items():
            merge_shared(shared, key, value, number, plan.errors)
        for position, url in nonempty(values, PHOTO_FIELDS).items():
            photo_key = f"{product_code}:{position}"
            photo_update = (product_code, position, url)
            merge_shared(plan.photos, photo_key, photo_update, number, plan.errors)
        variant_update = nonempty(values, VARIANT_FIELDS)
        if not variant and not {"price", "status"} <= variant_update.keys():
            plan.errors.append(f"ردیف {number}: قیمت و وضعیت برای تنوع جدید الزامی‌اند.")
        plan.variants[sku] = {"product_code": product_code, **variant_update}
        variant_before = {
            key: getattr(variant, key) for key in VARIANT_FIELDS.values()
        } if variant else {}
        plan.previous[f"variant:{sku}"] = [variant.pk, variant_before] if variant else None
        plan.preview.append({
            "number": number, "sku": sku, "product_code": product_code,
            "product_action": "به‌روزرسانی" if product else "ایجاد",
            "action": "به‌روزرسانی" if variant else "ایجاد",
            "before": variant_before.get("price"),
            "price": variant_update.get("price", variant_before.get("price")),
            "status_before": Variant.Status(variant.status).label if variant else None,
            "status": Variant.Status(variant_update.get("status", variant.status if variant else Variant.Status.INACTIVE)).label,
        })
    for code, updates in plan.products.items():
        product = products.get(code)
        if not product and not {"name", "category"} <= updates.keys():
            plan.errors.append(f"ردیف {first_row[code]}: نام و دسته برای محصول جدید الزامی‌اند.")
        if product:
            plan.previous[f"product:{code}"] = [
                product.pk, product.category_id, product.category.name, product.name, product.is_active,
                product.description, product.care,
                [(p.position, p.url, p.file.name) for p in product.photos.all()],
            ]
        else:
            plan.previous[f"product:{code}"] = None
    for entry in plan.preview:
        code = entry["product_code"]
        product = products.get(code)
        updates = plan.products[code]
        entry["name"] = updates.get("name", product.name if product else "")
        entry["category"] = updates.get("category", product.category.name if product else "")
        details = []
        variant = variants.get(entry["sku"])
        for label, field_name in PRODUCT_FIELDS.items():
            if field_name in updates:
                before = getattr(product, field_name, None)
                if isinstance(before, Category):
                    before = before.name
                if before != updates[field_name]:
                    details.append((label, before, updates[field_name]))
        variant_updates = plan.variants[entry["sku"]]
        for label, field_name in VARIANT_FIELDS.items():
            if field_name in ("price", "status") or field_name not in variant_updates:
                continue
            before = getattr(variant, field_name, None)
            if before != variant_updates[field_name]:
                details.append((label, before, variant_updates[field_name]))
        previous_photos = {photo.position: photo for photo in product.photos.all()} if product else {}
        for position in PHOTO_FIELDS.values():
            photo_update = plan.photos.get(f"{code}:{position}")
            if photo_update:
                photo = previous_photos.get(position)
                before = ("فایل بارگذاری‌شده" if photo.file else photo.url) if photo else None
                if before != photo_update[2]:
                    details.append((f"عکس {position}", before, photo_update[2]))
        entry["details"] = details
    return plan


def write_plan(plan):
    if plan.errors:
        raise ValidationError("فایل دارای خطاست.")
    products = {}
    for code, values in plan.products.items():
        updates = values.copy()
        if "category" in updates:
            updates["category"], _ = Category.objects.get_or_create(name=updates["category"])
        products[code], _ = Product.objects.update_or_create(code=code, defaults=updates)
    for code, values in plan.variants.items():
        updates = values.copy()
        updates["product"] = products[updates.pop("product_code")]
        Variant.objects.update_or_create(code=code, defaults=updates)
    for product_code, position, url in plan.photos.values():
        Photo.objects.update_or_create(product=products[product_code], position=position, defaults={"url": url, "file": ""})
