"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BrandLogo } from "@/components/brand/Logo";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";
import { MediaProvider } from "./media";
import { api, UIProvider } from "./ui";

type Item = { href: string; label: string; icon: string; badge?: number };

export function AdminShell({ user, newRequests, children }: { user: { name: string; role: string }; newRequests: number; children: ReactNode }) {
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;

  const groups: { title?: string; items: Item[] }[] = [
    { items: [{ href: "/admin", label: "داشبورد", icon: "home" }] },
    {
      title: "محتوا",
      items: [
        { href: "/admin/projects", label: "پروژه‌ها", icon: "folder" },
        { href: "/admin/project-categories", label: "دسته‌بندی پروژه‌ها", icon: "grid" },
        { href: "/admin/services", label: "خدمات", icon: "tools" },
        { href: "/admin/service-categories", label: "دسته‌بندی خدمات", icon: "grid" },
        { href: "/admin/testimonials", label: "نظرات مشتریان", icon: "quote" },
        { href: "/admin/statistics", label: "آمار و دستاوردها", icon: "chart" },
        { href: "/admin/process", label: "مراحل همکاری", icon: "layers" },
        { href: "/admin/faqs", label: "سؤالات متداول", icon: "question" },
        { href: "/admin/posts", label: "مقالات", icon: "file" },
        { href: "/admin/team", label: "اعضای تیم", icon: "users" },
      ],
    },
    {
      title: "صفحه‌ها و ظاهر",
      items: [
        { href: "/admin/settings/homepage", label: "صفحه اصلی", icon: "monitor" },
        { href: "/admin/settings/hero", label: "Hero", icon: "spark" },
        { href: "/admin/settings/motion", label: "سه‌بعدی و موشن", icon: "play" },
        { href: "/admin/settings/about", label: "درباره ما", icon: "users" },
        { href: "/admin/settings/logo", label: "مدیریت لوگو", icon: "image" },
        { href: "/admin/settings/theme", label: "رنگ و تم", icon: "palette" },
        { href: "/admin/navigation", label: "منوها", icon: "menu" },
        { href: "/admin/settings/seo", label: "سئو", icon: "globe" },
        { href: "/admin/settings/privacy", label: "حریم خصوصی", icon: "shield" },
        { href: "/admin/settings/terms", label: "شرایط استفاده", icon: "file" },
      ],
    },
    {
      title: "ارتباطات",
      items: [
        { href: "/admin/requests", label: "درخواست‌ها", icon: "inbox", badge: newRequests },
        { href: "/admin/settings/contact", label: "اطلاعات تماس و فرم", icon: "mail" },
      ],
    },
    {
      title: "سیستم",
      items: [
        { href: "/admin/media", label: "کتابخانه رسانه", icon: "image" },
        { href: "/admin/preview", label: "پیش‌نمایش و انتشار", icon: "eye" },
        { href: "/admin/history", label: "تاریخچه و بازگردانی", icon: "history" },
        { href: "/admin/settings/general", label: "تنظیمات عمومی", icon: "settings" },
        { href: "/admin/security", label: "امنیت و حساب", icon: "lock" },
      ],
    },
  ];

  const active = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));

  const logout = async () => {
    await api("/api/admin/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/admin/login");
  };

  const nav = (
    <nav aria-label="منوی مدیریت" className="space-y-5 p-3">
      {groups.map((group, i) => (
        <div key={i}>
          {group.title && <p className="mb-1.5 px-3 text-[11px] font-bold text-slate-500">{group.title}</p>}
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpenPath(null)}
                  aria-current={active(item.href) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                    active(item.href) ? "bg-[#1f6bff]/15 font-bold text-white" : "text-slate-400 hover:bg-[#111836] hover:text-slate-100",
                  )}
                >
                  <Icon name={item.icon} size={17} className={active(item.href) ? "text-[#17e0d6]" : ""} />
                  <span className="flex-1">{item.label}</span>
                  {item.badge ? <span className="rounded-full bg-[#ff3b5c] px-2 text-[11px] font-bold text-white">{item.badge.toLocaleString("fa-IR")}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  const brand = (
    <Link href="/admin" className="flex items-center gap-2.5 border-b border-[#1c2444] px-5 py-4" dir="ltr">
      <BrandLogo height={30} showName />
      <span className="ms-auto text-[11px] text-slate-500" dir="rtl">پنل مدیریت</span>
    </Link>
  );

  return (
    <UIProvider>
      <MediaProvider>
        <div className="min-h-screen bg-[#060a18] text-slate-100 lg:ps-64">
          <aside className="fixed inset-y-0 start-0 z-40 hidden w-64 flex-col border-e border-[#1c2444] bg-[#090e1f] lg:flex">
            {brand}
            <div className="flex-1 overflow-y-auto">{nav}</div>
          </aside>
          {open && (
            <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setOpenPath(null)}>
              <aside className="h-full w-72 overflow-y-auto border-e border-[#1c2444] bg-[#090e1f]" onClick={(e) => e.stopPropagation()}>
                {brand}
                {nav}
              </aside>
            </div>
          )}
          <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-[#1c2444] bg-[#060a18]/90 px-4 py-3 backdrop-blur lg:px-8">
            <button type="button" className="a-btn !px-2 lg:hidden" onClick={() => setOpenPath(pathname)} aria-label="منو">
              <Icon name="menu" />
            </button>
            <a href="/" target="_blank" rel="noopener" className="a-btn">
              <Icon name="external" size={15} />
              <span className="hidden sm:inline">مشاهده سایت</span>
            </a>
            <div className="ms-auto text-end">
              <p className="text-sm font-bold">{user.name}</p>
              <p className="text-[11px] text-slate-500">{user.role === "owner" ? "مالک" : "ویرایشگر"}</p>
            </div>
            <button type="button" className="a-btn" onClick={logout} aria-label="خروج">
              <Icon name="logout" size={15} />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </header>
          <main className="mx-auto max-w-6xl p-4 pb-24 lg:p-8">{children}</main>
        </div>
      </MediaProvider>
    </UIProvider>
  );
}
