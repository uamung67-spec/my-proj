"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  Globe2,
  HardDrive,
  Lock,
  ShieldCheck,
  GitCompareArrows,
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Activity,
  Sparkles,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { formatGb, formatGbRaw, cn } from "@/lib/utils";

interface DashboardPayload {
  authenticated: boolean;
  role: string | null;
  selectedPanel: {
    id: number;
    name: string;
    slug: string;
    licenseName: string;
    licenseAllowsModify: boolean;
    stars: number;
    lastPushDate: string;
    auditSummary: string;
    forkUrl: string;
  } | null;
  panels: Array<{
    id: number;
    name: string;
    slug: string;
    licenseName: string;
    licenseAllowsModify: boolean;
    realitySupported: boolean;
    verdict: string;
    isSelected: boolean;
  }>;
  nodes: Array<{
    id: number;
    name: string;
    code: string;
    flagEmoji: string;
    protocol: string;
    status: string;
    latencyMs: number;
    cpuPercent: number;
    ramPercent: number;
    activeUsers: number;
  }>;
  securityScore: {
    passed: number;
    total: number;
    percent: number;
  };
  summary: {
    totalQuotaGb: number;
    totalReservedGb: number;
    totalFinalizedUsedGb: number;
    totalLockedGb: number;
    totalAvailableGb: number;
    activeResellers: number;
    expiredResellers: number;
    totalResellers: number;
    onlineNodes: number;
    totalNodes: number;
    activeConfigs: number;
    sampleSubToken: string;
  };
  resellerBreakdown: Array<{
    id: number;
    name: string;
    tenantCode: string;
    effectiveStatus: string;
    daysLeft: number;
    totalQuotaGb: number;
    availableGb: number;
    reservedQuotaGb: number;
    usedTrafficGb: number;
    lockedCreditGb: number;
    utilizationPercent: number;
    activeConfigCount: number;
  }>;
  recentAlerts: Array<{
    id: number;
    severity: string;
    title: string;
    message: string;
  }>;
}

export default function DashboardPage() {
  const { brand, user } = useBrand();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, user]);

  const chartData =
    data?.resellerBreakdown.map((r) => ({
      name: r.name,
      "قابل استفاده": r.availableGb,
      رزروشده: r.reservedQuotaGb,
      "مصرف‌شده": r.usedTrafficGb,
      "قفل‌شده": r.lockedCreditGb,
    })) ?? [];

  return (
    <AppShell
      title="داشبورد مرکزی"
      subtitle={`${brand.brandName} · ${brand.brandTagline}`}
      actions={
        <div className="flex items-center gap-2">
          <Link
            href="/panels"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-600 transition"
          >
            <GitCompareArrows className="h-4 w-4 text-cyan-400" />
            <span>گزارش ۴ ریپو</span>
          </Link>
          <Link
            href="/configs"
            className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-lg hover:opacity-95 transition"
          >
            <KeyRound className="h-4 w-4" />
            <span>ساخت کانفیگ</span>
          </Link>
        </div>
      }
    >
      {loading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-900/80" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Login banner if guest */}
          {!user && (
            <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-indigo-400" />
                <div>
                  <h2 className="text-sm font-bold text-white">
                    نمای اجرایی و مقایسه ۴ فورک گیت‌هاب شما آماده است
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-300">
                    برای تست ایجاد کانفیگ، شبیه‌سازی اتمام حجم، سررسید فروشنده، اعتبار قفل‌شده و تغییر برند، با حساب ادمین یا فروشنده وارد شوید.
                  </p>
                </div>
              </div>
              <Link
                href="/login"
                className="brand-gradient shrink-0 rounded-xl px-4 py-2 text-xs font-bold text-white shadow"
              >
                ورود به پنل مدیریت
              </Link>
            </div>
          )}

          {/* Selected Core Verdict Banner */}
          {data.selectedPanel && (
            <div className="glass-panel brand-border-glow relative overflow-hidden rounded-3xl p-5 sm:p-6">
              <div className="pointer-events-none absolute -left-16 -top-16 h-60 w-60 opacity-20">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/brand-globe.png"
                  alt=""
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-2.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 border border-emerald-500/30">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>هسته انتخاب‌شده نهایی: {data.selectedPanel.name}</span>
                    </span>
                    <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-cyan-300">
                      {data.selectedPanel.licenseName}
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-white leading-relaxed">
                    معماری مبتنی بر {data.selectedPanel.name} — مقایسه ۴ ریپوی فورک‌شده (WhitePanel-UI · MHPanel · Z-E-U-S · RVG)
                  </h2>
                  <p className="text-xs sm:text-sm leading-7 text-slate-300">
                    {data.selectedPanel.auditSummary}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5 shrink-0">
                  <Link
                    href="/panels"
                    className="brand-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg"
                  >
                    <span>مقایسه تعاملی و امتیازدهی</span>
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                  <a
                    href={data.selectedPanel.forkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-slate-200 hover:border-slate-600 transition"
                  >
                    <span>مشاهده فورک گیت‌هاب</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* 4 quick pills */}
              <div className="relative mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {data.panels.map((p) => (
                  <Link
                    key={p.id}
                    href="/panels"
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-xs transition",
                      p.isSelected
                        ? "border-emerald-500/40 bg-emerald-500/10"
                        : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white truncate">{p.name}</span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0",
                          p.verdict === "recommended"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : p.verdict === "conditional"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-rose-500/20 text-rose-300"
                        )}
                      >
                        {p.verdict === "recommended"
                          ? "منتخب"
                          : p.verdict === "backup"
                            ? "پشتیبان"
                            : p.verdict === "conditional"
                              ? "مشروط"
                              : "مردود"}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span>{p.realitySupported ? "Reality بومی ✅" : "بدون Reality"}</span>
                      <span>{p.isSelected ? "هسته فعال ✅" : p.licenseAllowsModify ? "MIT آزاد" : "غیرمنتخب"}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="glass-panel rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">کل حجم اجاره‌داده‌شده</span>
                <HardDrive className="h-4.5 w-4.5 text-indigo-400" />
              </div>
              <div className="mt-3 text-2xl font-extrabold text-white">
                {formatGb(data.summary.totalQuotaGb)}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                <span>قابل استفاده: {formatGbRaw(data.summary.totalAvailableGb)}</span>
                <span className="text-violet-300">
                  رزرو: {formatGbRaw(data.summary.totalReservedGb)}
                </span>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">زیرفروشنده‌ها / مستأجرها</span>
                <Users className="h-4.5 w-4.5 text-cyan-400" />
              </div>
              <div className="mt-3 text-2xl font-extrabold text-white">
                {data.summary.totalResellers.toLocaleString("fa-IR")} حساب
              </div>
              <div className="mt-2 flex items-center gap-3 text-[11px]">
                <span className="text-emerald-400">
                  {data.summary.activeResellers.toLocaleString("fa-IR")} فعال
                </span>
                <span className="text-rose-400">
                  {data.summary.expiredResellers.toLocaleString("fa-IR")} سررسیدشده
                </span>
                <span className="text-slate-400">
                  {data.summary.activeConfigs.toLocaleString("fa-IR")} کانفیگ فعال
                </span>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">اعتبار قفل‌شده (قاعده ۶)</span>
                <Lock className="h-4.5 w-4.5 text-amber-400" />
              </div>
              <div className="mt-3 text-2xl font-extrabold text-amber-300">
                {formatGbRaw(data.summary.totalLockedGb)}
              </div>
              <div className="mt-2 text-[11px] text-slate-400">
                برگشتی پس از سررسید فروشنده (آزادسازی با تمدید)
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">نودها و امتیاز امنیت</span>
                <ShieldCheck className="h-4.5 w-4.5 text-emerald-400" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-white">
                  {data.summary.onlineNodes.toLocaleString("fa-IR")}/{data.summary.totalNodes.toLocaleString("fa-IR")}
                </span>
                <span className="text-xs text-emerald-400">آنلاین</span>
              </div>
              <div className="mt-2 text-[11px] text-slate-400">
                چک‌لیست امنیتی: {data.securityScore.passed}/{data.securityScore.total} (
                {data.securityScore.percent.toLocaleString("fa-IR")}٪)
              </div>
            </div>
          </div>

          {/* Main Grid: Quota Chart + Alerts */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            {/* Reseller Quota Breakdown Chart */}
            <div className="glass-panel rounded-2xl p-5 xl:col-span-2">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    تفکیک سهمیه فروشنده‌ها (GB) — معادله تعادل زنده
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    کل سهمیه = قابل استفاده + رزروشده + مصرف‌شده + اعتبار قفل‌شده
                  </p>
                </div>
                <Link
                  href="/resellers"
                  className="text-xs font-medium text-cyan-400 hover:underline shrink-0"
                >
                  مدیریت فروشنده‌ها
                </Link>
              </div>
              <div className="h-72 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "12px",
                        color: "#f8fafc",
                        direction: "rtl",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="قابل استفاده" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="رزروشده" stackId="a" fill="#6366f1" />
                    <Bar dataKey="مصرف‌شده" stackId="a" fill="#06b6d4" />
                    <Bar dataKey="قفل‌شده" stackId="a" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Alerts Feed */}
            <div className="glass-panel rounded-2xl p-5 flex flex-col">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  <span>هشدارهای هوشمند اخیر</span>
                </h3>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                  خودکار
                </span>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto">
                {data.recentAlerts.length === 0 ? (
                  <p className="text-xs text-slate-400">هشداری وجود ندارد.</p>
                ) : (
                  data.recentAlerts.map((a) => (
                    <div
                      key={a.id}
                      className={cn(
                        "rounded-xl border p-3 text-xs",
                        a.severity === "critical"
                          ? "border-rose-500/30 bg-rose-500/10"
                          : a.severity === "warning"
                            ? "border-amber-500/30 bg-amber-500/10"
                            : "border-slate-800 bg-slate-900/60"
                      )}
                    >
                      <div className="font-semibold text-white">{a.title}</div>
                      <p className="mt-1 leading-relaxed text-slate-300">
                        {a.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Multi-location Node Health Row */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Globe2 className="h-4.5 w-4.5 text-cyan-400" />
                <span>وضعیت نودهای مولتی‌لوکیشن</span>
              </h3>
              <Link href="/nodes" className="text-xs font-medium text-cyan-400 hover:underline">
                مشاهده و تست پینگ
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {data.nodes.map((node) => (
                <div
                  key={node.id}
                  className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white truncate">
                      {node.flagEmoji} {node.code}
                    </span>
                    <span
                      className={cn(
                        "inline-block h-2.5 w-2.5 rounded-full shrink-0",
                        node.status === "online"
                          ? "bg-emerald-400"
                          : node.status === "degraded"
                            ? "bg-amber-400"
                            : "bg-rose-500"
                      )}
                    />
                  </div>
                  <div className="mt-1 truncate text-[11px] text-slate-400">
                    {node.name}
                  </div>
                  <div className="mt-3 flex items-center justify-between text-[11px] font-mono-ltr text-slate-300">
                    <span className="flex items-center gap-1">
                      <Activity className="h-3 w-3 text-cyan-400" />
                      {node.latencyMs}ms
                    </span>
                    <span>CPU {node.cpuPercent}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4 PRD Test Scenario Shortcuts */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "تست ۱: اتمام حجم فروشنده",
                desc: "«آلفا لینک» روی ۹۲٪ سهمیه است؛ ساخت کانفیگ بیش از ۴۰GB مسدود می‌شود ولی قبلی‌ها فعال می‌مانند.",
                href: "/resellers",
                color: "text-amber-300 border-amber-500/25 bg-amber-500/5",
              },
              {
                title: "تست ۲: سررسید و اعتبار قفل‌شده",
                desc: "«پارس کلود» منقضی شده و ۱۱۸GB قفل دارد؛ با یک کلیک تمدید، اعتبار فوراً آزاد می‌شود.",
                href: "/resellers",
                color: "text-rose-300 border-rose-500/25 bg-rose-500/5",
              },
              {
                title: "تست ۳: قطع صریح و برگشت آنی",
                desc: "در صفحه کانفیگ‌ها، بدون دکمه pause، با قطع صریح، حجم مصرف‌نشده همان لحظه برمی‌گردد.",
                href: "/configs",
                color: "text-cyan-300 border-cyan-500/25 bg-cyan-500/5",
              },
              {
                title: "تست ۴: صفحه ساب با برند اختصاصی",
                desc: "مشاهده صفحه عمومی اشتراک مشتری همراه با QR کد، لوگو و رنگ اختصاصی فروشنده.",
                href: data.summary.sampleSubToken ? `/sub/${data.summary.sampleSubToken}` : "/configs",
                color: "text-emerald-300 border-emerald-500/25 bg-emerald-500/5",
              },
            ].map((card) => (
              <Link
                key={card.title}
                href={card.href}
                className={cn(
                  "rounded-2xl border p-4 transition hover:brightness-110",
                  card.color
                )}
              >
                <div className="text-xs font-bold">{card.title}</div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                  {card.desc}
                </p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
