"use client";

import React, { useState, useEffect, useCallback, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  GitCompareArrows,
  Globe2,
  Users,
  KeyRound,
  ShieldCheck,
  Palette,
  RefreshCw,
  Bell,
  LogOut,
  LogIn,
  Menu,
  X,
  ExternalLink,
  Zap,
  Server,
  Layers,
  Lock,
} from "lucide-react";
import { useBrand } from "./BrandContext";
import { cn, formatFaDateTime } from "@/lib/utils";

interface NotificationItem {
  id: number;
  severity: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

function BrandGlyph({ glyph }: { glyph: string }) {
  switch (glyph) {
    case "zap":
      return <Zap className="h-5 w-5 text-white" />;
    case "server":
      return <Server className="h-5 w-5 text-white" />;
    case "layers":
      return <Layers className="h-5 w-5 text-white" />;
    case "globe":
      return <Globe2 className="h-5 w-5 text-white" />;
    default:
      return <ShieldCheck className="h-5 w-5 text-white" />;
  }
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { brand, user, authLoading, logout } = useBrand();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [alerts, setAlerts] = useState<NotificationItem[]>([]);

  const loadAlerts = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.notifications ?? []);
      }
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const unreadCount = alerts.filter((a) => !a.isRead).length;

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    setAlerts((prev) => prev.map((a) => ({ ...a, isRead: true })));
  };

  const navItems = [
    {
      href: "/",
      label: "داشبورد مرکزی",
      icon: LayoutDashboard,
      roles: ["all"],
    },
    {
      href: "/panels",
      label: "مقایسه ۴ هسته پنل",
      icon: GitCompareArrows,
      badge: "گیت‌هاب",
      roles: ["all"],
    },
    {
      href: "/nodes",
      label: "مولتی‌لوکیشن و نودها",
      icon: Globe2,
      roles: ["all"],
    },
    {
      href: user?.role === "reseller" && user.resellerId ? `/resellers/${user.resellerId}` : "/resellers",
      label: user?.role === "reseller" ? "حساب و سهمیه من" : "سیستم زیرفروشنده",
      icon: Users,
      roles: ["all"],
    },
    {
      href: "/configs",
      label: "کانفیگ‌ها و لینک ساب",
      icon: KeyRound,
      roles: ["all"],
    },
    {
      href: "/branding",
      label: "برندینگ و قالب ساب",
      icon: Palette,
      roles: ["super_admin", "guest"],
    },
    {
      href: "/security",
      label: "امنیت و سخت‌سازی",
      icon: ShieldCheck,
      roles: ["super_admin", "guest"],
    },
    {
      href: "/updates",
      label: "آپدیت، بکاپ و نقشه راه",
      icon: RefreshCw,
      roles: ["super_admin", "guest"],
    },
  ].filter((item) => {
    if (item.roles.includes("all")) return true;
    if (!user) return item.roles.includes("guest");
    return item.roles.includes(user.role);
  });

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-5">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={brand.logoUrl}
              alt={brand.brandName}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
            />
          ) : (
            <div className="brand-gradient flex h-10 w-10 items-center justify-center rounded-xl shadow-lg shrink-0">
              <BrandGlyph glyph={brand.logoGlyph} />
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-base font-bold text-white">
              {brand.brandName}
            </div>
            <div className="truncate text-[11px] text-slate-400">
              هسته مرکزی · v1.8
            </div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
          aria-label="بستن منو"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Zero-public-signup badge */}
      <div className="mx-4 mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-300 flex items-center gap-2">
        <Lock className="h-3.5 w-3.5 shrink-0" />
        <span>تک‌ادمین · ثبت‌نام عمومی غیرفعال</span>
      </div>

      {/* Navigation */}
      <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                active
                  ? "text-white shadow-sm ring-1 ring-white/10"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
              )}
              style={
                active
                  ? {
                      background: `linear-gradient(135deg, color-mix(in srgb, ${brand.primaryColor} 28%, transparent), color-mix(in srgb, ${brand.secondaryColor} 14%, transparent))`,
                    }
                  : undefined
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={cn(
                    "h-4.5 w-4.5 shrink-0 transition-colors",
                    active ? "text-white" : "text-slate-500 group-hover:text-slate-300"
                  )}
                  style={active ? { color: brand.secondaryColor } : undefined}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && (
                <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}

        <div className="my-4 border-t border-slate-800/70" />

        <Link
          href="/sub/parsa-sara-demo"
          target="_blank"
          className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/60 px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white transition"
        >
          <span>پیش‌نمایش صفحه ساب مشتری</span>
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </Link>
      </nav>

      {/* Bottom account card */}
      <div className="border-t border-slate-800/80 p-4">
        {authLoading ? (
          <div className="h-12 animate-pulse rounded-xl bg-slate-800/60" />
        ) : user ? (
          <div className="rounded-xl bg-slate-900/90 p-3 border border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {user.displayName}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-block h-2 w-2 rounded-full",
                      user.role === "super_admin"
                        ? "bg-indigo-400"
                        : "bg-cyan-400"
                    )}
                  />
                  <span className="text-[11px] text-slate-400">
                    {user.role === "super_admin" ? "ادمین ارشد" : "زیرفروشنده ایزوله"}
                  </span>
                </div>
              </div>
              <button
                onClick={logout}
                className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition"
                title="خروج از حساب"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <Link
            href="/login"
            className="brand-gradient flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg transition hover:opacity-95"
          >
            <LogIn className="h-4 w-4" />
            <span>ورود ادمین / فروشنده</span>
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#080d1a]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:right-0 lg:z-30 lg:flex lg:w-68 lg:flex-col border-l border-slate-800/80 bg-[#0b1120]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-l border-slate-800 bg-[#0b1120]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pr-68">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#080d1a]/85 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 lg:hidden"
              aria-label="باز کردن منو"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold text-white sm:text-xl">
                {title}
              </h1>
              {subtitle && (
                <p className="truncate text-xs text-slate-400">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {actions}

            {/* Notifications bell */}
            <div className="relative">
              <button
                onClick={() => setBellOpen((v) => !v)}
                className="relative rounded-xl border border-slate-800 bg-slate-900/90 p-2.5 text-slate-300 hover:border-slate-700 hover:text-white transition"
                aria-label="اعلان‌ها"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -left-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setBellOpen(false)}
                  />
                  <div className="absolute left-0 top-12 z-20 w-80 max-w-[90vw] overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] shadow-2xl">
                    <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                      <span className="text-xs font-bold text-white">
                        اعلان‌ها و هشدارهای خودکار
                      </span>
                      {user && unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-[11px] text-cyan-400 hover:underline"
                        >
                          خوانده شدن همه
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
                      {!user ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          برای مشاهده هشدارهای فروشنده‌ها،{" "}
                          <Link href="/login" className="text-cyan-400 underline">
                            وارد شوید
                          </Link>
                          .
                        </div>
                      ) : alerts.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          اعلانی ثبت نشده است.
                        </div>
                      ) : (
                        alerts.map((a) => (
                          <div
                            key={a.id}
                            className={cn(
                              "px-4 py-3 text-xs",
                              !a.isRead && "bg-slate-800/35"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={cn(
                                  "font-semibold",
                                  a.severity === "critical"
                                    ? "text-rose-400"
                                    : a.severity === "warning"
                                      ? "text-amber-400"
                                      : a.severity === "success"
                                        ? "text-emerald-400"
                                        : "text-cyan-400"
                                )}
                              >
                                {a.title}
                              </span>
                            </div>
                            <p className="mt-1 leading-relaxed text-slate-300">
                              {a.message}
                            </p>
                            <div className="mt-1.5 text-[10px] text-slate-500">
                              {formatFaDateTime(a.createdAt)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
