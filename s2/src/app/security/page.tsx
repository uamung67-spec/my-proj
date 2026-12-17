"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Save,
  KeyRound,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { TwoFactorPanel } from "@/components/TwoFactorPanel";
import { cn, formatFaDateTime } from "@/lib/utils";

interface SecSettings {
  panelPort: number;
  panelBasePath: string;
  httpsEnabled: boolean;
  force2fa: boolean;
  ipAllowlistEnabled: boolean;
  allowedIps: string;
  dailyBackupEnabled: boolean;
  lastBackupAt: string | null;
  firewallPorts: string;
  publicSignupDisabled: boolean;
  adminTelegramId: string;
  adminTelegramUsername: string;
}

interface CheckItem {
  id: number;
  category: string;
  title: string;
  description: string;
  severity: string;
  status: "passed" | "warning" | "pending";
  checkedAt: string | null;
}

export default function SecurityPage() {
  const { user } = useBrand();
  const [settings, setSettings] = useState<SecSettings | null>(null);
  const [checklist, setChecklist] = useState<CheckItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/security", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setAuthError(true);
        return;
      }
      if (res.ok) {
        setAuthError(false);
        const d = await res.json();
        setSettings(d.settings);
        setChecklist(d.checklist ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, user]);

  const toggleChecklist = async (item: CheckItem) => {
    const nextStatus =
      item.status === "passed"
        ? "pending"
        : item.status === "pending"
          ? "warning"
          : "passed";
    const res = await fetch("/api/security", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checklistToggle: { id: item.id, status: nextStatus } }),
    });
    if (res.ok) {
      const d = await res.json();
      setChecklist(d.checklist ?? []);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setMsg("");
    setErr("");
    const res = await fetch("/api/security", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings }),
    });
    if (!res.ok) {
      setErr("خطا در ذخیره تنظیمات امنیتی.");
      return;
    }
    const d = await res.json();
    setSettings(d.settings);
    setMsg("تنظیمات ذخیره شد. اعمال پورت، مسیر، فایروال و IP Allowlist در مرحلهٔ ۷ روی سرور انجام می‌شود.");
  };

  const passedCount = checklist.filter((c) => c.status === "passed").length;

  return (
    <AppShell
      title="امنیت و سخت‌سازی سرور (بخش ۳ سند)"
      subtitle="چک‌لیست پیش از استقرار، تغییر پورت/مسیر، 2FA، IP Allowlist و ثبت‌نام عمومی مسدود"
    >
      {authError ? (
        <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
          <Lock className="mx-auto h-10 w-10 text-amber-400" />
          <h3 className="text-base font-bold text-white">
            تنظیمات امنیتی فقط برای ادمین ارشد قابل دسترسی است
          </h3>
          <Link href="/login" className="brand-gradient inline-flex rounded-xl px-5 py-2.5 text-xs font-bold text-white">
            ورود ادمین ارشد
          </Link>
        </div>
      ) : loading || !settings ? (
        <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />
      ) : (
        <div className="space-y-6">
          {msg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {err}
            </div>
          )}

          {/* Top Locked Guard Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-7 w-7 text-emerald-400" />
              <div>
                <div className="text-sm font-bold text-white">
                  ثبت‌نام عمومی و ارسال خودکار درخواست خرید غیرفعال است
                </div>
                <p className="text-xs text-emerald-100/80">
                  تنها مالک (ادمین ارشد) می‌تواند حساب زیرفروشنده بسازد · امتیاز چک‌لیست: {passedCount}/{checklist.length}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
              {checklist.length > 0 ? Math.round((passedCount / checklist.length) * 100) : 0}% موارد چک‌لیست تیک‌خورده
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            {/* Checklist */}
            <div className="glass-panel rounded-2xl p-5 xl:col-span-3 space-y-3">
              <h2 className="text-sm font-bold text-white">
                چک‌لیست امنیتی قبل از استقرار (برای تغییر وضعیت کلیک کنید)
              </h2>
              {checklist.map((item) => (
                <button
                  key={item.id}
                  onClick={() => toggleChecklist(item)}
                  className={cn(
                    "w-full text-right rounded-xl border p-3.5 transition flex items-start justify-between gap-3",
                    item.status === "passed"
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : item.status === "warning"
                        ? "border-amber-500/35 bg-amber-500/10"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                  )}
                >
                  <div className="flex items-start gap-3">
                    {item.status === "passed" ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    ) : item.status === "warning" ? (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                    ) : (
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-white">{item.title}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          {item.category}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0",
                      item.status === "passed"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : item.status === "warning"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-slate-800 text-slate-400"
                    )}
                  >
                    {item.status === "passed"
                      ? "تاییدشده"
                      : item.status === "warning"
                        ? "نیاز به بررسی"
                        : "در انتظار"}
                  </span>
                </button>
              ))}
            </div>

            {/* Hardening Config + 2FA */}
            <div className="space-y-5 xl:col-span-2">
              <TwoFactorPanel />

              <form onSubmit={saveSettings} className="glass-panel rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-white">پیکربندی سخت‌سازی پنل</h3>
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3 space-y-2">
                  <div className="text-xs font-bold text-cyan-200">آیدی تلگرام ادمین برای خرید پنل</div>
                  <input value={settings.adminTelegramId} onChange={(e) => setSettings((s) => s ? { ...s, adminTelegramId: e.target.value } : s)} placeholder="@username یا شناسهٔ عددی" dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr" />
                  <p className="text-[10px] text-slate-400">این آیدی در صفحهٔ ورود نمایش داده می‌شود. سایت هیچ پیامی ارسال نمی‌کند؛ فروشنده دستی در تلگرام هماهنگ می‌کند.</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">پورت سفارشی پنل</label>
                    <input
                      type="number"
                      value={settings.panelPort}
                      onChange={(e) =>
                        setSettings((s) => (s ? { ...s, panelPort: Number(e.target.value) } : s))
                      }
                      dir="ltr"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">مسیر مخفی ورود</label>
                    <input
                      value={settings.panelBasePath}
                      onChange={(e) =>
                        setSettings((s) => (s ? { ...s, panelBasePath: e.target.value } : s))
                      }
                      dir="ltr"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    پورت‌های مجاز فایروال (ufw / iptables)
                  </label>
                  <input
                    value={settings.firewallPorts}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, firewallPorts: e.target.value } : s))
                    }
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    IPهای مجاز ورود ادمین (هر خط یک CIDR)
                  </label>
                  <textarea
                    rows={3}
                    value={settings.allowedIps}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, allowedIps: e.target.value } : s))
                    }
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr"
                  />
                </div>
                <div className="space-y-2 text-xs text-slate-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.httpsEnabled}
                      onChange={(e) =>
                        setSettings((s) => (s ? { ...s, httpsEnabled: e.target.checked } : s))
                      }
                      className="accent-emerald-500"
                    />
                    HTTPS با گواهی معتبر Let&apos;s Encrypt فعال است
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.ipAllowlistEnabled}
                      onChange={(e) =>
                        setSettings((s) =>
                          s ? { ...s, ipAllowlistEnabled: e.target.checked } : s
                        )
                      }
                      className="accent-emerald-500"
                    />
                    محدودسازی ورود ادمین بر اساس IP Allowlist
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.dailyBackupEnabled}
                      onChange={(e) =>
                        setSettings((s) =>
                          s ? { ...s, dailyBackupEnabled: e.target.checked } : s
                        )
                      }
                      className="accent-emerald-500"
                    />
                    بکاپ روزانه خودکار (آخرین: {formatFaDateTime(settings.lastBackupAt)})
                  </label>
                </div>
                <button
                  type="submit"
                  className="brand-gradient inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> ذخیره پیکربندی امنیتی
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
