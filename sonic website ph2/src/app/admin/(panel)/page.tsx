import { desc, eq, isNotNull, sql } from "drizzle-orm";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { db } from "@/db";
import { auditLogs, contactSubmissions, documents, mediaAssets, posts, projects, services } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { DOCUMENTS, isDocumentKey, type ContactData, type LogoData, type SeoData } from "@/lib/cms/documents";
import { readDocument } from "@/lib/cms/store";
import { faDateTime, faNumber } from "@/lib/utils";

export const metadata = { title: "داشبورد" };

export default async function DashboardPage() {
  const admin = await requireAdmin();
  const [projectRows, [{ serviceCount }], [{ newCount }], [{ mediaCount }], logs, docDrafts, itemDrafts, contactDoc, logoDoc, seoDoc, [{ lastPublish }]] =
    await Promise.all([
      db.select({ id: projects.id, status: projects.status, cover: projects.coverId, features: projects.features, title: projects.title }).from(projects),
      db.select({ serviceCount: sql<number>`count(*)::int` }).from(services),
      db.select({ newCount: sql<number>`count(*)::int` }).from(contactSubmissions).where(eq(contactSubmissions.status, "new")),
      db.select({ mediaCount: sql<number>`count(*)::int` }).from(mediaAssets),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(8),
      db.select({ key: documents.key }).from(documents).where(isNotNull(documents.draft)),
      Promise.all(
        ([["projects", projects], ["services", services], ["posts", posts]] as const).map(async ([key, table]) =>
          (await db.select({ id: table.id, title: table.title }).from(table).where(isNotNull(table.draft))).map((r) => ({ ...r, key })),
        ),
      ),
      readDocument("contact"),
      readDocument("logo"),
      readDocument("seo"),
      db.select({ lastPublish: sql<string | null>`max(${documents.publishedAt})` }).from(documents),
    ]);

  const contact = contactDoc.published as unknown as ContactData;
  const logo = logoDoc.published as unknown as LogoData;
  const seo = seoDoc.published as unknown as SeoData;
  const published = projectRows.filter((p) => p.status === "published");
  const drafts = projectRows.filter((p) => p.status === "draft").length;
  const pending = [
    ...docDrafts.filter((d) => isDocumentKey(d.key)).map((d) => ({ label: DOCUMENTS[d.key as keyof typeof DOCUMENTS].label, href: `/admin/settings/${d.key}` })),
    ...itemDrafts.flat().map((r) => ({ label: r.title, href: `/admin/${r.key}/${r.id}` })),
  ];

  const checklist = [
    { ok: Boolean(contact.telegramUsername || contact.telegramUrl), label: "آیدی تلگرام را وارد کنید", href: "/admin/settings/contact" },
    { ok: Boolean(contact.email), label: "ایمیل کاری را وارد کنید", href: "/admin/settings/contact" },
    { ok: Boolean(logo.mainLogoId), label: "لوگوی رسمی SONIC را آپلود کنید (اکنون نشان پیش‌فرض است)", href: "/admin/settings/logo" },
    { ok: published.every((p) => p.cover), label: "برای پروژه‌های منتشرشده تصویر واقعی اضافه کنید", href: "/admin/projects" },
    { ok: published.every((p) => p.features.length), label: "قابلیت‌های واقعی پروژه‌ها را تکمیل کنید", href: "/admin/projects" },
    { ok: Boolean(seo.siteUrl), label: "دامنه سایت را در تنظیمات سئو ثبت کنید", href: "/admin/settings/seo" },
    { ok: admin.totpEnabled, label: "ورود دومرحله‌ای را فعال کنید", href: "/admin/security" },
  ].filter((c) => !c.ok);

  const cards = [
    { label: "کل پروژه‌ها", value: projectRows.length, icon: "folder", href: "/admin/projects" },
    { label: "منتشرشده", value: published.length, icon: "check", href: "/admin/projects" },
    { label: "پیش‌نویس", value: drafts, icon: "edit", href: "/admin/projects" },
    { label: "خدمات", value: serviceCount, icon: "tools", href: "/admin/services" },
    { label: "درخواست جدید", value: newCount, icon: "inbox", href: "/admin/requests", hot: newCount > 0 },
    { label: "فایل رسانه", value: mediaCount, icon: "image", href: "/admin/media" },
  ];

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-[#2a3462] bg-gradient-to-l from-[#0b1330] via-[#0e1a45] to-[#082a33] p-6 sm:p-8">
        <p className="text-sm text-slate-400">خوش آمدید،</p>
        <h1 className="mt-1 text-2xl font-black sm:text-3xl">{admin.name}</h1>
        <p className="mt-2 text-sm text-slate-300">
          وضعیت انتشار: سایت {seo.indexable ? "قابل ایندکس" : "از موتورهای جست‌وجو پنهان"} · {pending.length ? `${faNumber(pending.length)} پیش‌نویس منتشرنشده` : "همه تغییرات منتشر شده‌اند"}
          {lastPublish ? ` · آخرین انتشار تنظیمات: ${faDateTime(lastPublish)}` : ""}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/admin/projects/new" className="a-btn a-btn-primary">
            <Icon name="plus" size={16} />
            افزودن پروژه
          </Link>
          <Link href="/admin/settings/homepage" className="a-btn">
            <Icon name="edit" size={16} />
            ویرایش صفحه اصلی
          </Link>
          <Link href="/admin/preview" className="a-btn">
            <Icon name="eye" size={16} />
            پیش‌نمایش سایت
          </Link>
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <li key={c.label}>
            <Link href={c.href} className="a-card block p-4 transition-colors hover:border-[#3d4a85]">
              <Icon name={c.icon} size={20} className={c.hot ? "text-[#ff3b5c]" : "text-[#17e0d6]"} />
              <p className="mt-3 text-3xl font-black">{faNumber(c.value)}</p>
              <p className="text-xs text-slate-500">{c.label}</p>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="a-card p-5">
          <h2 className="mb-3 font-bold">تکمیل محتوا</h2>
          {checklist.length ? (
            <ul className="space-y-2">
              {checklist.map((c) => (
                <li key={c.label}>
                  <Link href={c.href} className="flex items-center gap-3 rounded-xl bg-[#070b19] px-3 py-2.5 text-sm hover:bg-[#111836]">
                    <span className="size-2 shrink-0 rounded-full bg-amber-400" />
                    <span className="flex-1">{c.label}</span>
                    <Icon name="arrow" size={15} className="text-slate-500" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-emerald-300">همه موارد اصلی تکمیل شده‌اند.</p>
          )}
          {pending.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-sm font-bold text-sky-300">پیش‌نویس‌های منتشرنشده</h3>
              <ul className="flex flex-wrap gap-2">
                {pending.map((p) => (
                  <li key={p.href}>
                    <Link href={p.href} className="a-btn !min-h-8">{p.label}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <section className="a-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">آخرین تغییرات</h2>
            <Link href="/admin/history" className="text-xs text-[#17e0d6]">همه</Link>
          </div>
          <ul className="space-y-2.5">
            {logs.map((l) => (
              <li key={l.id} className="flex gap-3 text-sm">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#1f6bff]" />
                <div className="min-w-0">
                  <p className="truncate">
                    <b>{l.action}</b> · {l.entity} <span className="text-slate-500" dir="auto">{l.summary}</span>
                  </p>
                  <p className="text-[11px] text-slate-500">{l.userName} · {faDateTime(l.createdAt)}</p>
                </div>
              </li>
            ))}
            {!logs.length && <li className="text-sm text-slate-500">هنوز تغییری ثبت نشده است.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
