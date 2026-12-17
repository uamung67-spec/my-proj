"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Plus,
  Lock,
  AlertTriangle,
  ArrowLeft,
  X,
  CheckCircle2,
  Clock,
  Shield,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { formatGb, formatGbRaw, formatToman, cn } from "@/lib/utils";

interface ResellerRow {
  id: number;
  tenantCode: string;
  name: string;
  email: string;
  telegramHandle: string;
  totalQuotaGb: number;
  reservedQuotaGb: number;
  usedTrafficGb: number;
  lockedCreditGb: number;
  availableGb: number;
  liveTotalUsedGb: number;
  effectiveStatus: string;
  daysLeft: number;
  utilizationPercent: number;
  activeConfigCount: number;
  totalRevenueToman: number;
  lowQuotaAlert: boolean;
  nearExpiryAlert: boolean;
  customSubdomain: string;
  customBrandName: string;
  customPrimaryColor: string;
}

export default function ResellersPage() {
  const { user } = useBrand();
  const [rows, setRows] = useState<ResellerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [form, setForm] = useState({
    name: "",
    email: "",
    username: "",
    password: "",
    telegramHandle: "",
    totalQuotaGb: 1000,
    durationDays: 30,
    customSubdomain: "",
    customBrandName: "",
    customRemarkPrefix: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/resellers", { cache: "no-store" });
      if (res.status === 401) {
        setAuthError(true);
        return;
      }
      if (res.ok) {
        setAuthError(false);
        const data = await res.json();
        setRows(data.resellers ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, user]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/resellers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        totalQuotaGb: Number(form.totalQuotaGb),
        durationDays: Number(form.durationDays),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "خطا در ایجاد فروشنده.");
      return;
    }
    setModalOpen(false);
    setForm({
      name: "",
      email: "",
      username: "",
      password: "",
      telegramHandle: "",
      totalQuotaGb: 1000,
      durationDays: 30,
      customSubdomain: "",
      customBrandName: "",
      customRemarkPrefix: "",
    });
    setMsg(`حساب مستأجر ایزوله «${data.reseller.name}» با موفقیت ساخته شد.`);
    load();
  };

  return (
    <AppShell
      title="سیستم زیرفروشنده (اجاره با جداسازی مستأجر)"
      subtitle="یک هسته مرکزی با سهمیه کاملاً مجزا، رزرو آنی، اعتبار قفل‌شده در سررسید و برندینگ اختیاری"
      actions={
        user?.role === "super_admin" ? (
          <button
            onClick={() => setModalOpen(true)}
            className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-lg"
          >
            <Plus className="h-4 w-4" />
            <span>ساخت حساب فروشنده</span>
          </button>
        ) : undefined
      }
    >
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

        {/* Quota Rules Summary Card */}
        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-bold text-cyan-300 mb-2">
            <Shield className="h-4 w-4" />
            <span>قواعد ۶گانه حجم و زمان (فعال در تراکنش‌های PostgreSQL)</span>
          </div>
          <div className="grid grid-cols-1 gap-2 text-[11px] text-slate-300 md:grid-cols-3">
            <div className="rounded-xl bg-slate-900/70 p-2.5">
              <strong>۱ و ۲:</strong> سهمیه اجاره‌ای مجزا؛ ساخت کانفیگ = رزرو آنی حجم (نمی‌تواند از موجودی بیشتر شود).
            </div>
            <div className="rounded-xl bg-slate-900/70 p-2.5">
              <strong>۳، ۴ و ۵:</strong> اتمام موجودی فقط ساخت جدید را می‌بندد؛ برگشت در پایان مهلت کانفیگ یا قطع صریح فروشنده.
            </div>
            <div className="rounded-xl bg-slate-900/70 p-2.5">
              <strong>۶:</strong> سررسید حساب، کانفیگ‌های قبلی را قطع نمی‌کند؛ حجم‌های برگشتی «ثبت ولی قفل» تا زمان تمدید می‌شوند.
            </div>
          </div>
        </div>

        {authError ? (
          <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
            <Lock className="mx-auto h-10 w-10 text-amber-400" />
            <h3 className="text-base font-bold text-white">
              دسترسی به فهرست زیرفروشنده‌ها نیازمند احراز هویت است
            </h3>
            <p className="text-xs text-slate-400">
              به‌دلیل جداسازی کامل مستأجر (Tenant Isolation)، برای مدیریت سهمیه فروشندگان ابتدا وارد شوید.
            </p>
            <Link
              href="/login"
              className="brand-gradient inline-flex rounded-xl px-5 py-2.5 text-xs font-bold text-white"
            >
              ورود ادمین ارشد / فروشنده
            </Link>
          </div>
        ) : loading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-2xl bg-slate-900" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {rows.map((r) => {
              const pAvail = r.totalQuotaGb > 0 ? (r.availableGb / r.totalQuotaGb) * 100 : 0;
              const pRes = r.totalQuotaGb > 0 ? (r.reservedQuotaGb / r.totalQuotaGb) * 100 : 0;
              const pUsed = r.totalQuotaGb > 0 ? (r.usedTrafficGb / r.totalQuotaGb) * 100 : 0;
              const pLock = r.totalQuotaGb > 0 ? (r.lockedCreditGb / r.totalQuotaGb) * 100 : 0;

              return (
                <div
                  key={r.id}
                  className={cn(
                    "glass-panel flex flex-col justify-between rounded-2xl border p-5",
                    r.effectiveStatus === "expired"
                      ? "border-rose-500/40"
                      : r.lowQuotaAlert || r.nearExpiryAlert
                        ? "border-amber-500/35"
                        : "border-slate-800/90"
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-white">{r.name}</h3>
                        <div className="mt-0.5 text-[11px] font-mono-ltr text-slate-400">
                          {r.tenantCode} · {r.telegramHandle || r.email}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0",
                          r.effectiveStatus === "active"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        )}
                      >
                        {r.effectiveStatus === "active" ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        {r.effectiveStatus === "active" ? "فعال" : "سررسیدشده"}
                      </span>
                    </div>

                    {/* Alert badges */}
                    {(r.lowQuotaAlert || r.nearExpiryAlert || r.lockedCreditGb > 0) && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {r.lowQuotaAlert && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
                            <AlertTriangle className="h-3 w-3" /> نزدیک اتمام حجم
                          </span>
                        )}
                        {r.nearExpiryAlert && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
                            <Clock className="h-3 w-3" /> {r.daysLeft} روز تا سررسید
                          </span>
                        )}
                        {r.lockedCreditGb > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-300">
                            <Lock className="h-3 w-3" /> اعتبار قفل: {formatGbRaw(r.lockedCreditGb)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Multi-segment Quota Bar */}
                    <div className="mt-4">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-400">سهمیه کل اجاره</span>
                        <span className="font-bold text-white">{formatGb(r.totalQuotaGb)}</span>
                      </div>
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
                        <div className="bg-cyan-400" style={{ width: `${pUsed}%` }} title="مصرف‌شده قطعی" />
                        <div className="bg-indigo-500" style={{ width: `${pRes}%` }} title="رزروشده" />
                        <div className="bg-amber-400" style={{ width: `${pLock}%` }} title="قفل‌شده" />
                        <div className="bg-emerald-500" style={{ width: `${pAvail}%` }} title="قابل استفاده" />
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg bg-slate-900/70 px-2.5 py-1.5">
                          <span className="text-emerald-400">● قابل استفاده: </span>
                          <span className="font-bold text-white">{formatGbRaw(r.availableGb)}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/70 px-2.5 py-1.5">
                          <span className="text-indigo-400">● رزروشده: </span>
                          <span className="font-bold text-white">{formatGbRaw(r.reservedQuotaGb)}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/70 px-2.5 py-1.5">
                          <span className="text-cyan-400">● مصرف زنده: </span>
                          <span className="font-bold text-white">{formatGbRaw(r.liveTotalUsedGb)}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/70 px-2.5 py-1.5">
                          <span className="text-amber-400">● قفل‌شده: </span>
                          <span className="font-bold text-amber-200">{formatGbRaw(r.lockedCreditGb)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{r.activeConfigCount.toLocaleString("fa-IR")} کانفیگ فعال</span>
                      <span>
                        {r.daysLeft > 0
                          ? `${r.daysLeft.toLocaleString("fa-IR")} روز مانده`
                          : `${Math.abs(r.daysLeft).toLocaleString("fa-IR")} روز گذشته`}
                      </span>
                    </div>
                    {r.customSubdomain && (
                      <div className="mt-2 truncate rounded-lg border border-slate-800 bg-slate-900/50 px-2.5 py-1 text-[10px] font-mono-ltr text-cyan-300">
                        برند اختصاصی: {r.customBrandName || "—"} ({r.customSubdomain})
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3.5">
                    <span className="text-[11px] text-slate-400">
                      فروش کل: {formatToman(r.totalRevenueToman)}
                    </span>
                    <Link
                      href={`/resellers/${r.id}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 transition"
                    >
                      <span>مدیریت و تاریخچه</span>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Reseller Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-700 bg-[#0f172a] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">ساخت حساب زیرفروشنده جدید</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-400">نام تجاری فروشنده</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                  placeholder="ستاره نت"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">آیدی تلگرام</label>
                <input
                  value={form.telegramHandle}
                  onChange={(e) => setForm((s) => ({ ...s, telegramHandle: e.target.value }))}
                  placeholder="@SetareNet"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">ایمیل ورود</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">نام کاربری</label>
                <input
                  required
                  value={form.username}
                  onChange={(e) => setForm((s) => ({ ...s, username: e.target.value }))}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">رمز ورود موقت</label>
                <input
                  required
                  type="password"
                  minLength={12}
                  value={form.password}
                  onChange={(e) => setForm((s) => ({ ...s, password: e.target.value }))}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">سهمیه (GB)</label>
                  <input
                    required
                    type="number"
                    min={10}
                    value={form.totalQuotaGb}
                    onChange={(e) => setForm((s) => ({ ...s, totalQuotaGb: Number(e.target.value) }))}
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">مهلت (روز)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.durationDays}
                    onChange={(e) => setForm((s) => ({ ...s, durationDays: Number(e.target.value) }))}
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">نام برند اختصاصی (اختیاری)</label>
                <input
                  value={form.customBrandName}
                  onChange={(e) => setForm((s) => ({ ...s, customBrandName: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">ساب‌دامین صفحه ساب (اختیاری)</label>
                <input
                  value={form.customSubdomain}
                  onChange={(e) => setForm((s) => ({ ...s, customSubdomain: e.target.value }))}
                  placeholder="sub.brand.example"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="brand-gradient rounded-xl px-5 py-2 text-xs font-bold text-white"
              >
                ایجاد حساب و تخصیص سهمیه
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
