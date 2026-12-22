import hashlib
import json
import re
import secrets
from dataclasses import dataclass
from decimal import Decimal

from django.db import transaction
from django.db.models import OuterRef, Prefetch, Subquery

from tooba.catalog.models import MAX_PRICE, Variant
from tooba.shop.catalog import normalized, page_rows
from tooba.shop.checkout import DIGITS, ShopError, _flow, _locked_cart
from tooba.shop.models import Cart

from .models import CareArticle, ComparisonItem, Complement, GuideOption, GuideQuestion, GuideSession

COMPARE_LIMIT = 3
RESULT_LIMIT = 3
BUDGET_STEP = "guide_budget"


def _enabled_questions():
    option_query = GuideOption.objects.filter(enabled=True)
    questions = list(GuideQuestion.objects.filter(enabled=True).prefetch_related(
        Prefetch("options", queryset=option_query, to_attr="enabled_choices"),
    ))
    budget = GuideQuestion.Kind.BUDGET
    if not any(question.kind == budget for question in questions):
        raise ShopError("مشاور هنوز آماده نیست. می‌توانید از دسته‌های محصولات یا پشتیبانی استفاده کنید.")
    return [question for question in questions if question.kind == budget or question.enabled_choices]


def _fingerprint(questions):
    payload = [
        [q.pk, q.kind, q.prompt, q.position, q.effective_weight,
         [(o.pk, o.label, o.values, o.budget_limit, o.position) for o in q.enabled_choices]]
        for q in questions
    ]
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()


@dataclass(frozen=True)
class Suggestion:
    variant: Variant
    score: int
    reasons: tuple[tuple[str, str], ...]


def _tokens(value):
    return {tag for part in re.split(r"[,،/؛;|\n]+", value) if (tag := normalized(part))}


def _suggestions(questions, answers):
    budget = next(answers[str(q.pk)] for q in questions if q.kind == GuideQuestion.Kind.BUDGET)
    preferences = []
    for question in questions:
        selected = answers.get(str(question.pk))
        if question.kind != GuideQuestion.Kind.BUDGET and selected and question.effective_weight:
            option = next(opt for opt in question.enabled_choices if opt.pk == selected)
            preferences.append((question, _tokens(option.values)))
    scored = []
    for variant in Variant.objects.orderable().filter(price__lte=budget).select_related("product"):
        score = 0
        reasons = []
        for question, targets in preferences:
            value = getattr(variant, question.kind)
            if _tokens(value) & targets:
                score += question.effective_weight
                reason = (str(question.get_kind_display()), value)
                if reason not in reasons:
                    reasons.append(reason)
        if score or not preferences:
            scored.append(Suggestion(variant, score, tuple(reasons)))
    scored.sort(key=lambda entry: (-entry.score, entry.variant.price, entry.variant.product.code, entry.variant.code))
    results = {}
    for entry in scored:
        results.setdefault(entry.variant.product_id, entry)
        if len(results) == RESULT_LIMIT:
            break
    return budget, list(results.values())


def _state(session, questions):
    state = {"token": session.token, "index": session.index, "total": len(questions)}
    if session.index == len(questions):
        budget, choices = _suggestions(questions, session.answers)
        return {**state, "budget": budget, "results": choices}
    question = questions[session.index]
    return {**state, "prompt": question.prompt, "kind": question.kind,
            "options": [(o.pk, o.label, o.budget_limit) for o in question.enabled_choices]}


def _load(cart, token):
    questions = _enabled_questions()
    session = GuideSession.objects.filter(cart=cart, token=token).first()
    if session is None or session.fingerprint != _fingerprint(questions):
        raise ShopError("این مرحله قدیمی است. مشاور را دوباره باز کنید.")
    return session, questions


def _move(cart, session, questions, index, answers):
    session.token = secrets.token_hex(8)
    session.index = index
    session.answers = answers
    session.save(update_fields=["token", "index", "answers"])
    if cart.step == BUDGET_STEP:
        _flow(cart)
    return _state(session, questions)


@transaction.atomic
def start_guide(telegram_id):
    cart = _locked_cart(telegram_id)
    questions = _enabled_questions()
    session, _ = GuideSession.objects.update_or_create(cart=cart, defaults={
        "token": secrets.token_hex(8), "fingerprint": _fingerprint(questions), "index": 0, "answers": {},
    })
    _flow(cart)
    return _state(session, questions)


def guide_page(telegram_id, token):
    cart = Cart.objects.filter(telegram_id=telegram_id).first()
    session, questions = _load(cart, token)
    return _state(session, questions)


@transaction.atomic
def answer_guide(telegram_id, token, option_id=None):
    cart = _locked_cart(telegram_id)
    session, questions = _load(cart, token)
    if session.index >= len(questions):
        raise ShopError("برای تغییر پاسخ از دکمهٔ بازگشت استفاده کنید.")
    question = questions[session.index]
    option = next((item for item in question.enabled_choices if item.pk == option_id), None)
    if option_id is not None and option is None:
        raise ShopError("گزینه متعلق به این دسته از پاسخ‌ها نیست.")
    if question.kind == GuideQuestion.Kind.BUDGET:
        if not option or option.budget_limit is None:
            raise ShopError("برای مشاور باید سقف بودجه انتخاب شود.")
        value = option.budget_limit
    else:
        value = option.pk if option else None
    return _move(cart, session, questions, session.index + 1, {**session.answers, str(question.pk): value})


@transaction.atomic
def go_back(telegram_id, token):
    cart = _locked_cart(telegram_id)
    session, questions = _load(cart, token)
    target = max(0, session.index - 1)
    keep = {str(question.pk) for question in questions[:target]}
    answers = {key: value for key, value in session.answers.items() if key in keep}
    return _move(cart, session, questions, target, answers)


@transaction.atomic
def ask_budget(telegram_id, token):
    cart = _locked_cart(telegram_id)
    session, questions = _load(cart, token)
    if session.index >= len(questions) or questions[session.index].kind != GuideQuestion.Kind.BUDGET:
        raise ShopError("این سؤال مربوط به بودجه نیست.")
    _flow(cart, BUDGET_STEP, {"token": token})


@transaction.atomic
def submit_budget_if_waiting(telegram_id, text):
    if not Cart.objects.filter(telegram_id=telegram_id, step=BUDGET_STEP).exists():
        return None
    cart = _locked_cart(telegram_id)
    if cart.step != BUDGET_STEP:
        return None
    entered = text.strip().translate(DIGITS).replace("٬", ",")
    if not re.fullmatch(r"[0-9]{1,12}|[0-9]{1,3}(?:,[0-9]{3}){1,3}", entered):
        raise ShopError("سقف بودجه را به صورت عدد صحیح به تومان وارد کنید، مانند ۲٬۵۰۰٬۰۰۰.")
    budget = int(entered.replace(",", ""))
    if not 1 <= budget <= MAX_PRICE:
        raise ShopError("عدد بودجه خارج از محدوده است.")
    session, questions = _load(cart, cart.draft["token"])
    question = questions[session.index]
    if question.kind != GuideQuestion.Kind.BUDGET:
        raise ShopError("این سؤال مربوط به بودجه نیست.")
    return _move(cart, session, questions, session.index + 1, {**session.answers, str(question.pk): budget})


def comparison(telegram_id):
    eligible = Variant.objects.orderable().values("pk")
    return list(Variant.objects.filter(
        pk__in=eligible, comparisonitem__cart__telegram_id=telegram_id,
    ).select_related("product").order_by("comparisonitem__pk"))


@transaction.atomic
def change_comparison(telegram_id, action, variant_id):
    cart = _locked_cart(telegram_id)
    if action == "remove":
        cart.comparison_items.filter(variant_id=variant_id).delete()
    else:
        eligible = Variant.objects.orderable()
        if not eligible.filter(pk=variant_id).exists():
            raise ShopError("این تنوع دیگر قابل مقایسه نیست.")
        cart.comparison_items.exclude(variant_id__in=eligible.values("pk")).delete()
        if not cart.comparison_items.filter(variant_id=variant_id).exists():
            if cart.comparison_items.count() >= COMPARE_LIMIT:
                raise ShopError("حداکثر سه تنوع را می‌توانید مقایسه کنید. ابتدا یکی را بردارید.")
            ComparisonItem.objects.create(cart=cart, variant_id=variant_id)
    return comparison(telegram_id)


UNITS = {
    "mm": Decimal("0.1"), "میلی متر": Decimal("0.1"), "میلیمتر": Decimal("0.1"),
    "cm": Decimal("1"), "سانتی متر": Decimal("1"), "سانتیمتر": Decimal("1"), "سانت": Decimal("1"),
    "m": Decimal("100"), "متر": Decimal("100"),
}


def comparison_dimensions(text):
    if not text:
        return "ثبت نشده"
    axes = re.split(r"[×x*]", normalized(text).replace("٫", "."))
    if not 1 <= len(axes) <= 3:
        return text
    parsed = [re.fullmatch(r"\s*([0-9]{1,8}(?:\.[0-9]{1,5})?)\s*(.*?)\s*", part) for part in axes]
    if not all(parsed):
        return text
    tail = parsed[-1][2]
    if not tail or any(part[2] and part[2] not in UNITS for part in parsed):
        return text
    if any(not part[2] for part in parsed) and len({part[2] for part in parsed if part[2]}) > 1:
        return text
    converted = [format((Decimal(part[1]) * UNITS[part[2] or tail]).normalize(), "f") for part in parsed]
    return " × ".join(converted) + " سانتی‌متر"


def _visible_complements(product_id):
    eligible = Variant.objects.orderable().values("product_id")
    return Complement.objects.filter(enabled=True, source_id=product_id,
                                     source_id__in=eligible, target_id__in=eligible)


def has_complements(product_id):
    return _visible_complements(product_id).exists()


def complements(product_id, page):
    cheapest = Variant.objects.orderable().filter(product_id=OuterRef("target_id")).order_by("price", "pk")
    rows = _visible_complements(product_id).select_related("target").annotate(
        min_price=Subquery(cheapest.values("price")[:1]),
    )
    return page_rows(rows, page)


def care_articles(page):
    return page_rows(CareArticle.objects.filter(published=True).defer("body", "image"), page)


def care_article(article_id):
    article = CareArticle.objects.filter(pk=article_id, published=True).first()
    if not article:
        raise ShopError("این آموزش در دسترس نیست.")
    payload = None
    if article.image:
        try:
            with article.image.open("rb") as stream:
                content = stream.read(5 * 1024 * 1024 + 1)
            if len(content) <= 5 * 1024 * 1024:
                payload = (content, article.image.name.rsplit("/", 1)[-1])
        except OSError:
            pass
    return article, payload
