"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  GitBranch,
  Database,
  FlaskConical,
  Rocket,
  CheckCircle2,
  Clock,
  Circle,
  Save,
  HardDriveDownload,
  Server,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { formatFaDateTime, cn } from "@/lib/utils";

interface UpdateRecord {
  id: number;
  version: string;
  upstreamTag: string;
  channel: string;
  backupFile: string;
  backupSizeMb: number;
  migrationsApplied: number;
  status: string;
  notes: string;
  createdAt: string;
}

interface RoadmapItem {
  id: number;
  stepNumber: number;
  title: string;
  description: string;
  status: "done" | "in_progress" | "todo";
  owner: string;
  notes: string;
}

interface InfraSpecs {
  lastBackupAt: string | null;
  vpsSpecsCpu: string;
  vpsSpecsRam: string;
  vpsLocation: string;
  resellerBrandMode: "central_only" | "optional_per_reseller" | "subdomain_enabled";
}

export default function UpdatesPage() {
  const { user } = useBrand();
  const [records, setRecords] = useState<UpdateRecord[]>([]);
  const [roadmap, setRoadmap] = useState<RoadmapItem[]>([]);
  const [infra, setInfra] = useState<InfraSpecs>({
    lastBackupAt: null,
    vpsSpecsCpu: "",
    vpsSpecsRam: "",
    vpsLocation: "",
    resellerBrandMode: "optional_per_reseller",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/updates", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setRecords(d.records ?? []);
        setRoadmap(d.roadmap ?? []);
        if (d.infra) setInfra(d.infra);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (
    action: "run_backup" | "run_staging_test" | "promote_production"
  ) => {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "برای اجرای عملیات وارد حساب ادمین ارشد شوید.");
        return;
      }
      setRecords(d.records ?? []);
      setMsg(
        action === "run_backup"
          ? "بکاپ کامل دیتابیس و تنظیمات خارجی با موفقیت ثبت شد."
          : action === "run_staging_test"
            ? "آپدیت در محیط staging تست و تأیید شد!"
            : "نسخه جدید پس از بکاپ خودکار به سرور اصلی منتقل شد."
      );
    } finally {
      setBusy(false);
    }
  };

  const cycleRoadmap = async (item: RoadmapItem) => {
    if (user?.role !== "super_admin") {
      setErr("برای تغییر وضعیت نقشه راه با حساب ادمین ارشد وارد شوید.");
      return;
    }
    const next =
      item.status === "todo"
        ? "in_progress"
        : item.status === "in_progress"
          ? "done"
          : "todo";
    const res = await fetch("/api/updates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_roadmap",
        roadmapId: item.id,
        roadmapStatus: next,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setRoadmap(d.roadmap ?? []);
    }
  };

  const saveInfra = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    const res = await fetch("/api/security", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: {
          vpsSpecsCpu: infra.vpsSpecsCpu,
          vpsSpecsRam: infra.vpsSpecsRam,
          vpsLocation: infra.vpsLocation,
          resellerBrandMode: infra.resellerBrandMode,
        },
      }),
    });
    if (!res.ok) {
      setErr("برای ذخیره مشخصات سرور، ورود ادمین ارشد لازم است.");
      return;
    }
    setMsg("مشخصات سرور (موارد باز بخش ۹) در دیتابیس ذخیره شد.");
  };

  return (
    <AppShell
      title="آپدیت بدون دردسر، بکاپ و نقشه راه اجرا"
      subtitle="چرخه فورک شخصی، جداسازی دیتابیس/برند، اسکریپت بکاپ و پیگیری بخش‌های ۷، ۸ و ۹ سند"
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            disabled title="فعال در مرحله ۷"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <HardDriveDownload className="h-4 w-4 text-cyan-400" />
            <span>بکاپ فوری</span>
          </button>
          <button
            disabled title="فعال در مرحله ۷"
            className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow disabled:opacity-50"
          >
            <FlaskConical className="h-4 w-4" />
            <span>تست آپدیت در Staging</span>
          </button>
        </div>
      }
    >
      {loading ? (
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

          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
            <strong className="text-amber-300">شفاف‌سازی مرحلهٔ ۱:</strong> بکاپ، staging و استقرار واقعی هنوز پیاده‌سازی نشده‌اند و دکمه‌های ساختگی غیرفعال شده‌اند. این عملیات در مرحلهٔ ۷ با pg_dump، بازیابی واقعی و systemd فعال می‌شوند.
          </div>

          {/* Update Pipeline Visual (Section 7) */}
          <div className="glass-panel rounded-2xl p-5">
            <h2 className="mb-4 text-sm font-bold text-white">
              خط لوله آپدیت امن (بدون تداخل با شخصی‌سازی‌های برند و زیرفروشنده)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { icon: GitBranch, title: "۱. فورک شخصی", desc: "ادغام دوره‌ای از WhitePanel-UI" },
                { icon: Database, title: "۲. داده‌های خارجی", desc: "/app/data، DB و برند خارج از کد" },
                { icon: HardDriveDownload, title: "۳. بکاپ خودکار", desc: "اسنپ‌شات قبل از هر آپدیت" },
                { icon: FlaskConical, title: "۴. تست Staging", desc: "مایگریشن + تست سلامت" },
                { icon: Rocket, title: "۵. سرور اصلی", desc: "استقرار بدون توقف" },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.title}
                    className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 text-center"
                  >
                    <Icon className="mx-auto h-5 w-5 text-cyan-400" />
                    <div className="mt-2 text-xs font-bold text-white">{step.title}</div>
                    <p className="mt-1 text-[11px] text-slate-400">{step.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            {/* Roadmap Section 8 */}
            <div className="glass-panel rounded-2xl p-5 xl:col-span-3 space-y-3">
              <h2 className="text-sm font-bold text-white">
                نقشه راه اجرای ۸ مرحله‌ای (کلیک برای تغییر وضعیت)
              </h2>
              {roadmap.map((item) => (
                <button
                  key={item.id}
                  onClick={() => cycleRoadmap(item)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-right transition hover:border-slate-600 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    {item.status === "done" ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    ) : item.status === "in_progress" ? (
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                    )}
                    <div>
                      <div className="text-xs font-bold text-white">
                        مرحله {item.stepNumber.toLocaleString("fa-IR")}: {item.title}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {item.description}
                      </p>
                      {item.notes && (
                        <p className="mt-1 text-[11px] text-cyan-300">{item.notes}</p>
                      )}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0",
                      item.status === "done"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : item.status === "in_progress"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-slate-800 text-slate-400"
                    )}
                  >
                    {item.status === "done"
                      ? "تکمیل"
                      : item.status === "in_progress"
                        ? "در حال انجام"
                        : "برنامه‌ریزی"}
                  </span>
                </button>
              ))}
            </div>

            {/* Section 9 Open Items + History */}
            <div className="space-y-5 xl:col-span-2">
              <form onSubmit={saveInfra} className="glass-panel rounded-2xl p-5 space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Server className="h-4.5 w-4.5 text-indigo-400" />
                  <span>موارد باز بخش ۹ (مشخصات VPS و سیاست برند)</span>
                </h3>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">پردازنده (CPU)</label>
                  <input
                    value={infra.vpsSpecsCpu}
                    onChange={(e) => setInfra((s) => ({ ...s, vpsSpecsCpu: e.target.value }))}
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">حافظه و دیسک (RAM / NVMe)</label>
                  <input
                    value={infra.vpsSpecsRam}
                    onChange={(e) => setInfra((s) => ({ ...s, vpsSpecsRam: e.target.value }))}
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">لوکیشن / دیتاسنتر سرور اصلی</label>
                  <input
                    value={infra.vpsLocation}
                    onChange={(e) => setInfra((s) => ({ ...s, vpsLocation: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">سیاست برند زیرفروشنده‌ها</label>
                  <select
                    value={infra.resellerBrandMode}
                    onChange={(e) =>
                      setInfra((s) => ({
                        ...s,
                        resellerBrandMode: e.target.value as InfraSpecs["resellerBrandMode"],
                      }))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="central_only">فقط برند مرکزی خودم</option>
                    <option value="optional_per_reseller">برند مستقل اختیاری برای هر فروشنده</option>
                    <option value="subdomain_enabled">برند مستقل + ساب‌دامین جداگانه</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="brand-gradient inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> ذخیره مشخصات
                </button>
              </form>

              {/* Update History */}
              <div className="glass-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">تاریخچه بکاپ و آپدیت‌ها</h3>
                  <button
                    disabled title="فعال در مرحله ۷"
                    className="text-[11px] font-medium text-emerald-400 hover:underline"
                  >
                    اعمال به Prod
                  </button>
                </div>
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {records.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-ltr font-bold text-white">{rec.version}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-cyan-300">
                          {rec.channel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{rec.notes}</p>
                      <div className="flex justify-between text-[10px] font-mono-ltr text-slate-500">
                        <span>{rec.backupSizeMb} MB</span>
                        <span>{formatFaDateTime(rec.createdAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
