import re
import unicodedata

from django.db.models import Exists, OuterRef

from tooba.catalog.models import Category, Photo, Product, Variant

from .checkout import DIGITS, tidy
from .models import Cart, Order

PAGE_SIZE = 8
NORMALIZE = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", "\u200c": " ", "\u200d": " ", "ـ": ""})


def normalized(value):
    value = unicodedata.normalize("NFKC", value).translate(DIGITS).translate(NORMALIZE).casefold()
    value = "".join(char for char in value if not unicodedata.combining(char))
    return tidy(value)


def code_key(value):
    return re.sub(r"[^a-z0-9]", "", normalized(value))


def page_rows(rows, page):
    start = page * PAGE_SIZE
    window = list(rows[start:start + PAGE_SIZE + 1])
    return window[:PAGE_SIZE], len(window) > PAGE_SIZE


def categories(page):
    available = Variant.objects.orderable().filter(product__category_id=OuterRef("pk"))
    return page_rows(Category.objects.filter(Exists(available)).order_by("name", "pk"), page)


def products(category_id, page):
    available = Variant.objects.orderable().filter(product_id=OuterRef("pk"))
    queryset = Product.objects.filter(Exists(available), category_id=category_id)
    return page_rows(queryset, page)


def product_card(product_id, page):
    variants = Variant.objects.orderable().filter(product_id=product_id)
    product = Product.objects.filter(pk=product_id).select_related("category").first()
    if not product or not variants.exists():
        return None, [], False, 0
    rows, more = page_rows(variants, page)
    return product, rows, more, product.photos.count()


def variant_card(variant_id):
    return Variant.objects.orderable().filter(pk=variant_id).select_related("product").first()


def product_photo(product_id, page):
    available = Variant.objects.orderable().filter(product_id=product_id)
    if not available.exists():
        return None
    photos = Photo.objects.filter(product_id=product_id).select_related("product")
    window = list(photos[page:page + 2])
    if not window:
        return None
    image = window[0]
    if image.url:
        return image.product.name, image.url, None, len(window) > 1
    try:
        with image.file.open("rb") as stream:
            return image.product.name, stream.read(5 * 1024 * 1024 + 1), image.file.name.rsplit("/", 1)[-1], len(window) > 1
    except OSError:
        return image.product.name, None, None, len(window) > 1


def search(telegram_id, page):
    query = Cart.objects.filter(telegram_id=telegram_id).values_list("search_term", flat=True).first() or ""
    terms = normalized(query).split()
    # Only interpret code-like input as a SKU. Dropping Persian letters from
    # a product name with a number otherwise matches unrelated product codes.
    key = code_key(query) if re.fullmatch(r"[a-z0-9\s_-]+", normalized(query)) else ""
    if not terms:
        return query, [], False
    results = {}
    fields = ("pk", "code", "product_id", "product__code", "product__name", "product__category__name")
    for variant_id, sku, product_id, product_code, name, category in Variant.objects.orderable().values_list(*fields):
        if key and key == code_key(sku):
            results[product_id] = (0, name, product_code, variant_id, sku)
            continue
        if product_id in results:
            continue
        text = normalized(f"{name} {category}")
        if key and key == code_key(product_code):
            rank = 1
        elif all(term in text for term in terms) or (key and (
            key in code_key(product_code) or key in code_key(sku)
        )):
            rank = 2
        else:
            continue
        results[product_id] = (rank, name, product_code, None, None)
    entries = sorted(results.items(), key=lambda entry: (entry[1][0], normalized(entry[1][1]), entry[1][2]))
    rows, more = page_rows(entries, page)
    return query, rows, more


def orders(telegram_id, page):
    return page_rows(Order.objects.filter(telegram_id=telegram_id), page)


def order_details(telegram_id, order_id):
    return Order.objects.filter(telegram_id=telegram_id, pk=order_id).prefetch_related("lines").first()
