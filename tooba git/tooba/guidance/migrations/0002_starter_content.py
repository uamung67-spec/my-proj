from django.db import migrations


def seed_content(apps, schema_editor):
    alias = schema_editor.connection.alias
    Question = apps.get_model("guidance", "GuideQuestion")
    Option = apps.get_model("guidance", "GuideOption")
    Article = apps.get_model("guidance", "CareArticle")
    prompts = [
        ("budget", "سقف بودجهٔ شما برای هر کالا چقدر است؟", [
            ("تا یک میلیون", "", 1_000_000),
            ("تا سه میلیون", "", 3_000_000),
            ("تا پنج میلیون", "", 5_000_000),
        ]),
        ("usage", "این محصول را برای چه کاربردی می‌خواهید؟", [
            ("پذیرایی", "پذیرایی\nسرو\nسرو غذا", None),
            ("مصرف روزمره", "روزمره\nمصرف روزمره", None),
            ("هدیه", "هدیه", None),
        ]),
        ("style", "کدام سبک را ترجیح می‌دهید؟", [
            ("ساده", "ساده\nمینیمال", None),
            ("مدرن", "مدرن", None),
            ("کلاسیک", "کلاسیک\nسنتی", None),
        ]),
    ]
    for position, (kind, prompt, options) in enumerate(prompts, 1):
        question = Question.objects.using(alias).create(kind=kind, prompt=prompt, position=position)
        Option.objects.using(alias).bulk_create([
            Option(question=question, label=label, values=values, budget_limit=limit, position=index)
            for index, (label, values, limit) in enumerate(options, 1)
        ])
    articles = [
        ("wash", "شستن ظروف چوبی", "ظرف چوبی را با دست، آب ولرم و مقدار کمی مایع ظرف‌شویی ملایم بشویید. "
         "از خیساندن طولانی و ماشین ظرف‌شویی پرهیز کنید. اگر روش نگهداری ویژه‌ای برای محصول نوشته شده، همان را دنبال کنید."),
        ("dry", "خشک‌کردن پس از شست‌وشو", "رطوبت روی ظرف را با دستمال تمیز بگیرید. ظرف را در جای دارای گردش هوا بگذارید "
         "تا کاملاً خشک شود و بعد داخل کابینت قرار دهید."),
        ("oil", "روغن‌کاری چوب", "اگر پرداخت محصول نیاز به روغن‌کاری دارد، از روغن مخصوص ظروف چوبی که برای تماس با غذا مناسب است "
         "استفاده کنید. سطح باید تمیز و خشک باشد. روش مصرف روغن و دستور نگهداری محصول را بررسی کنید."),
        ("storage", "نگهداری روزمره", "ظرف را پس از خشک‌شدن کامل در محل خشک بگذارید. برای سرو غذای داغ یا استفاده به‌عنوان زیرقابلمه، "
         "محدودیت درج‌شده برای همان محصول را رعایت کنید و ظرف را مستقیماً روی منبع حرارت قرار ندهید."),
    ]
    Article.objects.using(alias).bulk_create([
        Article(topic=topic, title=title, body=body, position=index)
        for index, (topic, title, body) in enumerate(articles, 1)
    ])


class Migration(migrations.Migration):
    dependencies = [("guidance", "0001_initial")]
    operations = [migrations.RunPython(seed_content, migrations.RunPython.noop)]
