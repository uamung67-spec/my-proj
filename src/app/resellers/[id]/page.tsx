"use client";

import React, { useEffect, useState, useCallback, useRef, use } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Lock,
  Unlock,
  RefreshCw,
  Scissors,
  Clock,
  ExternalLink,
  Save,
  Plus,
  AlertTriangle,
  History,
  Palette,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfigLifecycleBadge, type ConfigLocation } from "@/components/ConfigLifecycleBadge";
import { ResetResellerPassword } from "@/components/ResetResellerPassword";
import { submitCloseConfig } from "@/lib/config-ui";
import { useBrand } from "@/components/BrandContext";
import {
  formatGbRaw,
  formatFaDate,
  formatFaDateTime,
  formatToman,
  txTypeLabel,
  cn,
} from "@/lib/utils";

interface DetailData {
  reseller: {
    id: number;
    tenantCode: string;
    isAdminOwned: boolean;
    name: string;
    email: string;
    telegramHandle: string;
    totalQuotaGb: number;
    reservedQuotaGb: number;
    usedTrafficGb: number;
    lockedCreditGb: number;
    availableGb: number;
    activeUsedGb: number;
    liveTotalUsedGb: number;
    expiresAt: string;
    daysLeft: number;
    effectiveStatus: string;
    customSubdomain: string;
    customBrandName: string;
    customPrimaryColor: string;
    customRemarkPrefix: string;
    customWelcomeText: string;
  };
  configs: Array<{
    id: number;
    clientName: string;
    remark: string;
    subToken: string;
    protocol: string;
    allLocations: boolean;
    allocatedGb: number;
    usedGb: number;
    refundedGb: number;
    priceToman: number;
    status: string;
    engineProvisionStatus: string;
    expiresAt: string;
    locations: ConfigLocation[];
    daysLeft: number;
    node: { code: string; flagEmoji: string; name: string } | null;
  }>;
  transactions: Array<{
    id: number;
    type: string;
    amountGb: number;
    isLocked: boolean;
    balanceAfterAvailableGb: number;
    lockedAfterGb: number;
    description: string;
    actorName: string;
    createdAt: string;
  }>;
}

export default function ResellerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { user } = useBrand();
  const [data, setData] = useState<DetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [renewOpen, setRenewOpen] = useState(false);
  const [workingConfig, setWorkingConfig] = useState<number | null>(null);
  const closeKeys = useRef(new Map<string, string>());
  const operationLock = useRef(false);
  const [renewForm, setRenewForm] = useState({ addDays: 30, addQuotaGb: 0 });
  const [brandForm, setBrandForm] = useState({
    customBrandName: "",
    customSubdomain: "",
    customPrimaryColor: "#06B6D4",
    customRemarkPrefix: "",
    customWelcomeText: "",
  });

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/resellers/${id}`, { cache: "no-store" });
      if (!res.ok) {
        const d = await res.json();
        setErr(d.error || "خطا در بارگذاری اطلاعات فروشنده.");
        return;
      }
      const d: DetailData = await res.json();
      setData(d);
      setBrandForm({
        customBrandName: d.reseller.customBrandName || "",
        customSubdomain: d.reseller.customSubdomain || "",
        customPrimaryColor: d.reseller.customPrimaryColor || "#06B6D4",
        customRemarkPrefix: d.reseller.customRemarkPrefix || "",
        customWelcomeText: d.reseller.customWelcomeText || "",
      });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleClose = async (cfgId: number, remark: string, action: "terminate" | "settle") => {
    if (operationLock.current) return;
    if (action === "terminate" && !confirm(`«${remark}» به‌طور دائمی قطع شود؟ برگشت حجم پس از تأیید نودها ثبت می‌شود.`)) return;
    operationLock.current = true; setWorkingConfig(cfgId); setErr(""); setMsg("");
    try { setMsg(await submitCloseConfig(cfgId, action, closeKeys.current)); await load(); }
    catch (error) { setErr(error instanceof Error ? error.message : "ثبت عملیات ممکن نشد."); }
    finally { operationLock.current = false; setWorkingConfig(null); }
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch(`/api/resellers/${id}/renew`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        addDays: Number(renewForm.addDays),
        addQuotaGb: Number(renewForm.addQuotaGb),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "خطا در تمدید حساب.");
      return;
    }
    setRenewOpen(false);
    setMsg(
      `حساب با موفقیت تمدید شد!${d.unlockedGb > 0 ? ` مقدار ${d.unlockedGb} GB اعتبار قفل‌شده فوراً آزاد شد.` : ""}`
    );
    load();
  };

  const saveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch(`/api/resellers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(brandForm),
    });
    if (!res.ok) {
      setErr("خطا در ذخیره برند فروشنده.");
      return;
    }
    setMsg("تنظیمات برند اختصاصی صفحه ساب فروشنده ذخیره شد.");
    load();
  };

  if (loading) {
    return (
      <AppShell title="بارگذاری حساب فروشنده...">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell title="حساب فروشنده">
        <div className="glass-panel rounded-2xl p-8 text-center text-sm text-rose-300">
          {err || "فروشنده یافت نشد."}
        </div>
      </AppShell>
    );
  }

  const r = data.reseller;
  const invariantSum = Math.round(
    (r.availableGb + r.reservedQuotaGb + r.usedTrafficGb + r.lockedCreditGb) * 100
  ) / 100;

  return (
    <AppShell
      title={r.isAdminOwned ? "فروش مستقیم · Sonic Direct" : `فروشنده: ${r.name}`}
      subtitle={r.isAdminOwned ? "حساب غیر‌اجاره‌ای ادمین" : `${r.tenantCode} · تاریخ سررسید: ${formatFaDate(r.expiresAt)}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/resellers"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>همه فروشندگان</span>
          </Link>
          {user?.role === "super_admin" && !r.isAdminOwned && <ResetResellerPassword key={r.id} resellerId={r.id} name={r.name} />}
          {user?.role === "super_admin" && !r.isAdminOwned && (
            <button
              onClick={() => setRenewOpen(true)}
              className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-lg"
            >
              <RefreshCw className="h-4 w-4" />
              <span>تمدید و آزادسازی قفل</span>
            </button>
          )}
        </div>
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

        {/* Mathematical Invariant Live Ledger Bar */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">
              ترازنامه دقیق حجم (معادله تعادل زنده)
            </h2>
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold",
                r.effectiveStatus === "active"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-rose-500/15 text-rose-300"
              )}
            >
              {r.isAdminOwned ? "فروش مستقیم" : r.effectiveStatus === "active"
                ? `فعال (${r.daysLeft} روز باقی‌مانده)`
                : "منقضی‌شده — ساخت جدید مسدود است"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 text-center">
            <div className="rounded-xl border border-slate-700 bg-slate-900 p-3">
              <div className="text-[11px] text-slate-400">کل سهمیه اجاره</div>
              <div className="mt-1 text-lg font-extrabold text-white">
                {r.isAdminOwned ? "—" : formatGbRaw(r.totalQuotaGb)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="text-[11px] text-emerald-300">قابل استفاده</div>
              <div className="mt-1 text-lg font-extrabold text-emerald-200">
                {r.isAdminOwned ? "بدون سقف اجاره" : formatGbRaw(r.availableGb)}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3">
              <div className="text-[11px] text-indigo-300">رزروشده (شامل صف)</div>
              <div className="mt-1 text-lg font-extrabold text-indigo-200">
                {formatGbRaw(r.reservedQuotaGb)}
              </div>
            </div>
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3">
              <div className="text-[11px] text-cyan-300">مصرف قطعی‌شده</div>
              <div className="mt-1 text-lg font-extrabold text-cyan-200">
                {formatGbRaw(r.usedTrafficGb)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-amber-300 flex items-center justify-center gap-1">
                <Lock className="h-3 w-3" /> اعتبار قفل‌شده
              </div>
              <div className="mt-1 text-lg font-extrabold text-amber-200">
                {formatGbRaw(r.lockedCreditGb)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <p className="max-w-xl text-[11px] leading-6 text-slate-300">
              {r.isAdminOwned ? "فروش مستقیم سقف اجاره ندارد." : `جمع اجزای سهمیه: ${formatGbRaw(invariantSum)} از ${r.isAdminOwned ? "—" : formatGbRaw(r.totalQuotaGb)}.`}{" "}
              رزرو کانفیگ تا تأیید حذف روی نودهای مربوط، برگشت داده نمی‌شود.
            </p>
            <Link href={r.isAdminOwned ? "/configs" : `/configs?reseller=${r.id}`} className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-[11px] font-medium text-indigo-300"><Plus className="h-3.5 w-3.5" /> ساخت کانفیگ</Link>
          </div>
        </div>

        {/* Expired Alert */}
        {r.effectiveStatus === "expired" && (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs leading-relaxed text-rose-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>
              <strong className="text-rose-300">حساب این فروشنده سررسید شده است:</strong>{" "}
              کانفیگ‌های فعال فعلی مشتریان هیچ‌گونه قطعی یا اختلالی ندارند. فقط ساخت کانفیگ جدید مسدود شده و حجم‌های برگشتی از این لحظه به ستون «اعتبار قفل‌شده» منتقل می‌شوند تا زمانی که ادمین ارشد حساب را تمدید کند.
            </div>
          </div>
        )}

        {/* Configs Table */}
        <div className="glass-panel overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h3 className="text-sm font-bold text-white">
              کانفیگ‌های مشتری (بدون حذف/قطع موقت — فقط قطع صریح یا پایان مهلت)
            </h3>
            <span className="text-[11px] text-slate-400">
              {data.configs.length.toLocaleString("fa-IR")} کانفیگ
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-900/90 text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">نام کانفیگ (Remark)</th>
                  <th className="px-4 py-3 font-medium">لوکیشن</th>
                  <th className="px-4 py-3 font-medium">مصرف / رزرو</th>
                  <th className="px-4 py-3 font-medium">قیمت فروش</th>
                  <th className="px-4 py-3 font-medium">وضعیت</th>
                  <th className="px-4 py-3 font-medium">اقدام مجاز</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.configs.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-white">{c.remark}</div>
                      {c.status === "active" && new Date(c.expiresAt).getTime() > Date.now() && (
                        <Link href={`/sub/${c.subToken}`} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:underline">
                          مشاهدهٔ صفحهٔ ساب <ExternalLink className="h-2.5 w-2.5" />
                        </Link>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {c.allLocations ? "🌐 همه لوکیشن‌ها" : `${c.node?.flagEmoji ?? ""} ${c.node?.code ?? "—"}`}
                    </td>
                    <td className="px-4 py-3 font-mono-ltr text-slate-200">
                      {c.usedGb} / {c.allocatedGb} GB
                      {c.refundedGb > 0 && (
                        <div className="text-[10px] text-amber-300">برگشتی: {c.refundedGb} GB</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{formatToman(c.priceToman)}</td>
                    <td className="px-4 py-3"><ConfigLifecycleBadge config={c} /></td>
                    <td className="px-4 py-3">
                      {c.status === "active" && (new Date(c.expiresAt).getTime() <= Date.now() ? (
                        <button type="button" disabled={workingConfig !== null} onClick={() => void handleClose(c.id, c.remark, "settle")} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[10px] text-amber-200 disabled:opacity-50"><Clock className="h-3 w-3" />تسویهٔ انقضا</button>
                      ) : (
                        <button type="button" disabled={workingConfig !== null} onClick={() => void handleClose(c.id, c.remark, "terminate")} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[10px] text-rose-300 disabled:opacity-50"><Scissors className="h-3 w-3" />قطع صریح</button>
                      ))}
                      {c.status === "revoking" && <span className="text-[10px] text-slate-400">ساب بسته است</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom 2-col: Ledger + Reseller White-label Branding */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
          <div className="glass-panel rounded-2xl p-5 xl:col-span-3">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
              <History className="h-4.5 w-4.5 text-cyan-400" />
              <span>تاریخچه برگشت‌ها و دفتر کل سهمیه (تغییرناپذیر)</span>
            </h3>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pl-1">
              {data.transactions.map((tx) => (
                <div
                  key={tx.id}
                  className={cn(
                    "rounded-xl border p-3 text-xs",
                    tx.isLocked
                      ? "border-amber-500/35 bg-amber-500/10"
                      : tx.amountGb > 0
                        ? "border-emerald-500/25 bg-emerald-500/5"
                        : "border-slate-800 bg-slate-900/70"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      {tx.isLocked && <Lock className="h-3.5 w-3.5 text-amber-400" />}
                      {txTypeLabel(tx.type)}
                    </span>
                    <span
                      className={cn(
                        "font-mono-ltr font-bold",
                        tx.isLocked
                          ? "text-amber-300"
                          : tx.amountGb > 0
                            ? "text-emerald-400"
                            : "text-indigo-300"
                      )}
                    >
                      {tx.amountGb > 0 ? `+${tx.amountGb}` : tx.amountGb} GB
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                    {tx.description}
                  </p>
                  <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[10px] text-slate-500 font-mono-ltr">
                    <span>
                      avail: {tx.balanceAfterAvailableGb} GB | locked: {tx.lockedAfterGb} GB
                    </span>
                    <span>
                      {tx.actorName} · {formatFaDateTime(tx.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={saveBranding} className="glass-panel rounded-2xl p-5 xl:col-span-2 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <Palette className="h-4.5 w-4.5 text-indigo-400" />
              <span>برند مستقل صفحه ساب فروشنده (اختیاری)</span>
            </h3>
            <p className="text-[11px] leading-relaxed text-slate-400">
              اگر خالی بماند، برند مرکزی پنل برای مشتریان این فروشنده نمایش داده می‌شود.
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-400">نام برند فروشنده</label>
              <input
                value={brandForm.customBrandName}
                onChange={(e) => setBrandForm((s) => ({ ...s, customBrandName: e.target.value }))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">ساب‌دامین اختصاصی</label>
              <input
                value={brandForm.customSubdomain}
                onChange={(e) => setBrandForm((s) => ({ ...s, customSubdomain: e.target.value }))}
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">پیشوند Remark</label>
                <input
                  value={brandForm.customRemarkPrefix}
                  onChange={(e) =>
                    setBrandForm((s) => ({ ...s, customRemarkPrefix: e.target.value }))
                  }
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">رنگ اصلی</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={brandForm.customPrimaryColor || "#06B6D4"}
                    onChange={(e) =>
                      setBrandForm((s) => ({ ...s, customPrimaryColor: e.target.value }))
                    }
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-700 bg-slate-900"
                  />
                  <span className="font-mono-ltr text-xs text-slate-300">
                    {brandForm.customPrimaryColor}
                  </span>
                </div>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">پیام خوش‌آمد صفحه ساب</label>
              <textarea
                rows={2}
                value={brandForm.customWelcomeText}
                onChange={(e) =>
                  setBrandForm((s) => ({ ...s, customWelcomeText: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="brand-gradient inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white"
            >
              <Save className="h-3.5 w-3.5" /> ذخیره برند اختصاصی فروشنده
            </button>
          </form>
        </div>
      </div>

      {/* Renew Modal */}
      {renewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleRenew}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0f172a] p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-bold text-white">
              تمدید حساب و آزادسازی اعتبار قفل‌شده
            </h3>
            {r.lockedCreditGb > 0 && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                با تأیید تمدید، مقدار <strong>{formatGbRaw(r.lockedCreditGb)}</strong> اعتبار قفل‌شده فوراً به موجودی قابل استفاده بازگردانده می‌شود!
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">افزایش مهلت (روز)</label>
                <input
                  type="number"
                  min={1}
                  value={renewForm.addDays}
                  onChange={(e) =>
                    setRenewForm((s) => ({ ...s, addDays: Number(e.target.value) }))
                  }
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">سهمیه اضافی (GB)</label>
                <input
                  type="number"
                  min={0}
                  value={renewForm.addQuotaGb}
                  onChange={(e) =>
                    setRenewForm((s) => ({ ...s, addQuotaGb: Number(e.target.value) }))
                  }
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenewOpen(false)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white"
              >
                <Unlock className="h-3.5 w-3.5" /> تایید تمدید
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
