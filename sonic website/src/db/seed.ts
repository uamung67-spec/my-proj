import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  adminUsers,
  documents,
  faqs,
  navItems,
  processSteps,
  projectCategories,
  projects,
  serviceCategories,
  services,
  statistics,
} from "@/db/schema";
import { DOCUMENTS } from "@/lib/cms/documents";
import { hashPassword } from "@/lib/auth/password";

/**
 * Seeds only facts taken from the project brief (brand, services, process, product names).
 * No invented statistics, testimonials, team members or product features.
 */
export async function seed() {
  for (const def of Object.values(DOCUMENTS)) {
    await db.insert(documents).values({ key: def.key, published: def.defaults }).onConflictDoNothing();
  }
  await seedOwnerFromEnv();

  const [marker] = await db.select({ key: documents.key }).from(documents).where(eq(documents.key, "_seed"));
  if (marker) return;

  await db.transaction(async (tx) => {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(projects);
    if (count === 0) {
      const categories = await tx
        .insert(projectCategories)
        .values([
          { title: "محصولات SONIC", slug: "sonic-products", sortOrder: 1 },
          { title: "ربات تلگرام", slug: "telegram-bot", sortOrder: 2 },
          { title: "وب‌سایت", slug: "website", sortOrder: 3 },
          { title: "Mini App", slug: "mini-app", sortOrder: 4 },
          { title: "اتوماسیون", slug: "automation", sortOrder: 5 },
        ])
        .returning();
      const productCategory = categories.find((c) => c.slug === "sonic-products")!.id;
      const pending = "یکی از محصولات SONIC. معرفی کامل، تصاویر محیط کاربری و قابلیت‌ها به‌زودی همین‌جا منتشر می‌شود.";
      await tx.insert(projects).values([
        { title: "Sonic Farmer", slug: "sonic-farmer", summary: pending, categoryId: productCategory, accent: "#17e0d6", featured: true, status: "published", publishedAt: new Date(), sortOrder: 1 },
        { title: "Sonic Order Maker", slug: "sonic-order-maker", summary: pending, categoryId: productCategory, accent: "#ff3b5c", featured: true, status: "published", publishedAt: new Date(), sortOrder: 2 },
      ]);

      const serviceCats = await tx
        .insert(serviceCategories)
        .values([
          { title: "تلگرام", slug: "telegram", sortOrder: 1 },
          { title: "وب", slug: "web", sortOrder: 2 },
          { title: "سیستم و اتوماسیون", slug: "systems", sortOrder: 3 },
        ])
        .returning();
      const cat = (slug: string) => serviceCats.find((c) => c.slug === slug)!.id;
      const published = { status: "published" as const, publishedAt: new Date() };
      await tx.insert(services).values([
        {
          ...published, sortOrder: 1, slug: "telegram-bots", icon: "bot", categoryId: cat("telegram"),
          title: "توسعه ربات تلگرام",
          summary: "ربات‌های سریع و کاربردی برای فروش، پشتیبانی، اطلاع‌رسانی و خودکارسازی کارها.",
          description: "ربات تلگرام می‌تواند نقطه تماس مستقیم شما با کاربران باشد. از تعریف سناریو و منوها تا اتصال به پایگاه داده و سرویس‌های دیگر، ربات را متناسب با نیاز واقعی کار طراحی و توسعه می‌دهیم.",
          features: ["منو و دکمه‌های تعاملی", "اتصال به API و سرویس‌ها", "پنل مدیریت در صورت نیاز", "استقرار و نگهداری توافقی"],
          useCases: ["ثبت و پیگیری سفارش", "پشتیبانی و پاسخ‌گویی", "اطلاع‌رسانی و مدیریت کانال", "ابزارهای داخلی تیم"],
        },
        {
          ...published, sortOrder: 2, slug: "web-development", icon: "web", categoryId: cat("web"),
          title: "طراحی و توسعه وب‌سایت",
          summary: "وب‌سایت و وب‌اپلیکیشن‌های سریع، واکنش‌گرا و قابل مدیریت با طراحی اختصاصی.",
          description: "از سایت معرفی برند تا سامانه‌های تحت وب؛ طراحی رابط کاربری، توسعه فرانت‌اند و بک‌اند و پنل مدیریت را متناسب با هدف پروژه انجام می‌دهیم.",
          features: ["طراحی اختصاصی و RTL", "پنل مدیریت محتوا", "بهینه‌سازی سرعت و سئو", "نمایش صحیح در موبایل و دسکتاپ"],
          useCases: ["وب‌سایت رسمی برند", "وب‌اپلیکیشن و داشبورد", "صفحه معرفی محصول", "سامانه ثبت سفارش"],
        },
        {
          ...published, sortOrder: 3, slug: "telegram-mini-apps", icon: "miniapp", categoryId: cat("telegram"),
          title: "توسعه Telegram Mini Apps",
          summary: "اپلیکیشن‌هایی که داخل تلگرام اجرا می‌شوند و بدون نصب، تجربه‌ای کامل می‌دهند.",
          description: "Mini App سادگی ربات را با آزادی یک وب‌اپ ترکیب می‌کند. رابط کاربری، منطق و اتصال به ربات را یکپارچه پیاده‌سازی می‌کنیم.",
          features: ["ورود با حساب تلگرام", "هماهنگی با تم تلگرام", "اتصال به ربات", "عملکرد سبک در موبایل"],
          useCases: ["فروشگاه درون تلگرام", "ابزارهای کاربرمحور", "داشبورد سبک", "کمپین تعاملی"],
        },
        {
          ...published, sortOrder: 4, slug: "automation", icon: "automation", categoryId: cat("systems"),
          title: "اتوماسیون و سیستم‌های اختصاصی",
          summary: "کارهای تکراری را به سیستم بسپارید؛ راهکاری متناسب با فرایند واقعی شما.",
          description: "فرایندهای دستی را بررسی می‌کنیم و برای بخش‌هایی که ارزشش را دارد، سیستم یا اتوماسیون اختصاصی طراحی می‌کنیم.",
          features: ["تحلیل فرایند", "یکپارچه‌سازی API", "زمان‌بندی و اعلان", "ثبت رویداد و خطایابی"],
          useCases: ["همگام‌سازی داده بین سرویس‌ها", "گزارش‌گیری خودکار", "مدیریت سفارش", "اعلان و پیگیری خودکار"],
        },
        {
          ...published, sortOrder: 5, slug: "software-tools", icon: "tools", categoryId: cat("systems"),
          title: "توسعه نرم‌افزار و ابزارهای دیجیتال",
          summary: "ابزارهای اختصاصی برای نیازهایی که نرم‌افزارهای آماده پوشش نمی‌دهند.",
          description: "وقتی ابزار آماده کافی نیست، نرم‌افزاری می‌سازیم که دقیقاً با شیوه کار شما هماهنگ باشد و همراه نیازها رشد کند.",
          features: ["معماری قابل توسعه", "مستندسازی", "آزمایش و بهینه‌سازی", "پشتیبانی توافقی"],
          useCases: ["ابزار مدیریت داخلی", "نمونه اولیه محصول (MVP)", "پنل و داشبورد", "سرویس بک‌اند و API"],
        },
      ]);

      const simple = { status: "published" as const };
      await tx.insert(processSteps).values([
        { ...simple, sortOrder: 1, number: "01", title: "شناخت نیاز", description: "اطلاعات را دریافت می‌کنیم، ایده را بررسی می‌کنیم و هدف پروژه را دقیق می‌شناسیم." },
        { ...simple, sortOrder: 2, number: "02", title: "طراحی راهکار", description: "امکانات، معماری و مسیر اجرا را مشخص می‌کنیم." },
        { ...simple, sortOrder: 3, number: "03", title: "توسعه و آزمایش", description: "محصول را پیاده‌سازی، تست و بهینه‌سازی می‌کنیم." },
        { ...simple, sortOrder: 4, number: "04", title: "تحویل و پشتیبانی", description: "پروژه را تحویل می‌دهیم و پشتیبانی توافق‌شده را ارائه می‌کنیم." },
      ]);
      await tx.insert(faqs).values([
        { ...simple, sortOrder: 1, question: "چگونه می‌توان پروژه جدید ثبت کرد؟", answer: "از فرم صفحه «تماس با ما» درخواست خود را ثبت کنید. نام، راه ارتباطی، نوع پروژه و توضیحی کوتاه برای شروع گفت‌وگو کافی است." },
        { ...simple, sortOrder: 2, question: "روند شروع همکاری چیست؟", answer: "ابتدا نیاز و هدف پروژه را با هم مرور می‌کنیم، سپس امکانات و مسیر اجرا تعیین می‌شود و پس از توافق، توسعه آغاز می‌شود." },
        { ...simple, sortOrder: 3, question: "آیا پروژه‌ها به‌صورت اختصاصی توسعه داده می‌شوند؟", answer: "بله. هر پروژه بر اساس نیاز، هدف و شیوه کار شما طراحی و توسعه داده می‌شود." },
        { ...simple, sortOrder: 4, question: "آیا امکان پشتیبانی وجود دارد؟", answer: "خدمات پشتیبانی بر اساس توافق هر پروژه تعریف می‌شود و در شروع همکاری درباره آن تصمیم می‌گیریم." },
        { ...simple, sortOrder: 5, question: "برای ثبت درخواست چه اطلاعاتی لازم است؟", answer: "شرح کوتاهی از ایده یا مسئله، نوع محصول موردنظر، امکانات ضروری و یک راه ارتباطی." },
      ]);
      await tx.insert(statistics).values([
        { ...simple, sortOrder: 1, title: "محصولات معرفی‌شده", source: "projects" },
        { ...simple, sortOrder: 2, title: "حوزه‌های تخصصی", source: "services" },
        { sortOrder: 3, title: "پروژه‌های تکمیل‌شده", source: "manual", status: "draft" as const },
        { sortOrder: 4, title: "مشتریان", source: "manual", status: "draft" as const },
        { sortOrder: 5, title: "سال فعالیت", source: "manual", status: "draft" as const },
      ]);
      await tx.insert(navItems).values([
        ...["header", "footer"].flatMap((location) => [
          { ...simple, location, sortOrder: 1, label: "پروژه‌ها", href: "/projects" },
          { ...simple, location, sortOrder: 2, label: "خدمات", href: "/services" },
          { ...simple, location, sortOrder: 3, label: "درباره ما", href: "/about" },
          { ...simple, location, sortOrder: 4, label: "تماس با ما", href: "/contact" },
        ]),
      ]);
    }
    await tx.insert(documents).values({ key: "_seed", published: { at: new Date().toISOString() } }).onConflictDoNothing();
  });
}

async function seedOwnerFromEnv() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(adminUsers);
  if (count > 0) return;
  await db.insert(adminUsers).values({ email, name: "مدیر SONIC", role: "owner", passwordHash: await hashPassword(password) });
}
