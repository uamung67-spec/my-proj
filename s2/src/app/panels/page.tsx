"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  ExternalLink,
  Star,
  GitFork,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sliders,
  Gauge,
  Save,
  Award,
} from "lucide-react";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { safeJsonArray, cn } from "@/lib/utils";

interface PanelRow {
  id: number;
  slug: string;
  name: string;
  forkUrl: string;
  upstreamUrl: string;
  upstreamAuthor: string;
  architecture: string;
  language: string;
  licenseName: string;
  licenseAllowsModify: boolean;
  licenseAllowsResell: boolean;
  stars: number;
  forks: number;
  openIssues: number;
  lastPushDate: string;
  repoSizeKb: number;
  realitySupported: boolean;
  realityNotes: string;
  scoreRealitySpeed: number;
  scoreMultiNode: number;
  scoreSecurity: number;
  scoreApi: number;
  scoreBranding: number;
  scoreLicense: number;
  verdict: string;
  isSelected: boolean;
  prosJson: string;
  consJson: string;
  auditSummary: string;
  benchmarkMbps: number;
  benchmarkLatencyMs: number;
  benchmarkRamMb: number;
  testedOnReality: boolean;
}

const CHART_COLORS: Record<string, string> = {
  "whitepanel-ui": "#10b981",
  mhpanel: "#6366f1",
  "z-e-u-s": "#f59e0b",
  rvg: "#06b6d4",
};

export default function PanelsComparisonPage() {
  const { user } = useBrand();
  const [panels, setPanels] = useState<PanelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<PanelRow | null>(null);
  const [benchForm, setBenchForm] = useState({
    benchmarkMbps: 0,
    benchmarkLatencyMs: 0,
    benchmarkRamMb: 0,
    testedOnReality: false,
  });

  // Dynamic criterion weight sliders
  const [weights, setWeights] = useState({
    reality: 25,
    multinode: 15,
    security: 20,
    api: 15,
    branding: 10,
    license: 15,
  });

  const loadPanels = useCallback(async () => {
    try {
      const res = await fetch("/api/panels", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setPanels(data.panels ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPanels();
  }, [loadPanels]);

  const rankedPanels = useMemo(() => {
    const totalW =
      weights.reality +
        weights.multinode +
        weights.security +
        weights.api +
        weights.branding +
        weights.license || 1;

    return panels
      .map((p) => {
        const weighted =
          (p.scoreRealitySpeed * weights.reality +
            p.scoreMultiNode * weights.multinode +
            p.scoreSecurity * weights.security +
            p.scoreApi * weights.api +
            p.scoreBranding * weights.branding +
            p.scoreLicense * weights.license) /
          totalW;
        return { ...p, weightedScore: Math.round(weighted * 10) / 10 };
      })
      .sort((a, b) => b.weightedScore - a.weightedScore);
  }, [panels, weights]);

  const radarData = useMemo(() => {
    const axes: Array<{ label: string; key: keyof PanelRow }> = [
      { label: "سرعت Reality", key: "scoreRealitySpeed" },
      { label: "مولتی‌نود", key: "scoreMultiNode" },
      { label: "امنیت", key: "scoreSecurity" },
      { label: "API کامل", key: "scoreApi" },
      { label: "برندینگ", key: "scoreBranding" },
      { label: "آزادی لایسنس", key: "scoreLicense" },
    ];
    return axes.map((axis) => {
      const row: Record<string, string | number> = { metric: axis.label };
      for (const p of panels) {
        row[p.slug] = Number(p[axis.key]);
      }
      return row;
    });
  }, [panels]);

  const benchmarkChartData = panels.map((p) => ({
    name: p.name,
    "سرعت (Mbps)": p.benchmarkMbps,
    "پینگ (ms)": p.benchmarkLatencyMs,
  }));

  const selectCore = async (panelId: number) => {
    setMessage("");
    const res = await fetch(`/api/panels/${panelId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selectAsCore: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "برای تغییر هسته اصلی باید با حساب ادمین ارشد وارد شوید.");
      return;
    }
    setPanels(data.panels ?? []);
    setMessage("هسته اصلی با موفقیت به‌روزرسانی و در دیتابیس ثبت شد.");
  };

  const saveBenchmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = await fetch(`/api/panels/${editing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        benchmarkMbps: Number(benchForm.benchmarkMbps),
        benchmarkLatencyMs: Number(benchForm.benchmarkLatencyMs),
        benchmarkRamMb: Number(benchForm.benchmarkRamMb),
        testedOnReality: benchForm.testedOnReality,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "خطا در ثبت بنچمارک (ورود ادمین لازم است).");
      return;
    }
    setPanels(data.panels ?? []);
    setEditing(null);
    setMessage(`نتایج تست Reality برای ${editing.name} ذخیره شد.`);
  };

  return (
    <AppShell
      title="مقایسه ۴ هسته پنل (هسته منتخب: WhitePanel-UI)"
      subtitle="ممیزی مستقیم فورک‌های uamung67-spec: WhitePanel-UI، MHPanel، Z-E-U-S و RVG"
    >
      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />
      ) : (
        <div className="space-y-6">
          {message && (
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-200">
              {message}
            </div>
          )}

          {/* Selected Core Confirmation Banner */}
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <Award className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="space-y-1.5 text-xs sm:text-sm leading-relaxed text-emerald-50">
                <div className="font-bold text-emerald-300">
                  هسته منتخب نهایی: WhitePanel-UI (با تأیید مجوز توسط مالک پروژه)
                </div>
                <p>
                  مطابق دستور و مجوز استفاده اعلام‌شده برای ساخت پنل مجزا،{" "}
                  <strong>WhitePanel-UI</strong> به‌عنوان پایه اصلی انتخاب شد. بررسی{" "}
                  <span className="font-mono-ltr">Dockerfile</span> و پوشه{" "}
                  <span className="font-mono-ltr">backend/</span> تأیید کرد این پنل از هسته سریع{" "}
                  <strong>Go 1.23 (edge-gateway)</strong> با بیلد <span className="font-mono-ltr">garble</span>، مسیرهای مخفی قابل تنظیم (<span className="font-mono-ltr">ADMIN_PATH</span> / <span className="font-mono-ltr">SUB_PATH</span> / <span className="font-mono-ltr">PORT</span>)، و داده‌های ماندگار در <span className="font-mono-ltr">/app/data</span> بهره می‌برد.
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Weight Sliders + Radar Chart */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            <div className="glass-panel rounded-2xl p-5 xl:col-span-2">
              <div className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
                <Sliders className="h-4.5 w-4.5 text-cyan-400" />
                <span>وزن‌دهی تعاملی معیارها</span>
              </div>
              <div className="space-y-4">
                {[
                  { key: "reality", label: "سرعت و عملکرد هسته (Reality)" },
                  { key: "multinode", label: "پشتیبانی از مولتی‌نود / لوکیشن" },
                  { key: "security", label: "سابقه امنیتی، 2FA و بازبینی کد" },
                  { key: "api", label: "داشتن API کامل و RBAC" },
                  { key: "branding", label: "شخصی‌سازی ظاهر و برند" },
                  { key: "license", label: "آزادی لایسنس برای فورک و اجاره" },
                ].map((item) => {
                  const k = item.key as keyof typeof weights;
                  return (
                    <div key={item.key}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="text-slate-300">{item.label}</span>
                        <span className="font-mono-ltr text-cyan-300">{weights[k]}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={40}
                        value={weights[k]}
                        onChange={(e) =>
                          setWeights((prev) => ({
                            ...prev,
                            [k]: Number(e.target.value),
                          }))
                        }
                        className="h-1.5 w-full cursor-pointer accent-indigo-500"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Ranked Live Output */}
              <div className="mt-6 space-y-2 border-t border-slate-800 pt-4">
                <div className="text-xs font-bold text-slate-300">
                  رتبه‌بندی زنده بر اساس وزن‌های شما:
                </div>
                {rankedPanels.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl bg-slate-900/80 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2 font-semibold text-white">
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: CHART_COLORS[p.slug] || "#6366f1" }}
                      >
                        {idx + 1}
                      </span>
                      {p.name}
                    </span>
                    <span className="font-mono-ltr font-bold text-emerald-300">
                      {p.weightedScore} / 10
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Charts */}
            <div className="grid gap-6 xl:col-span-3">
              <div className="glass-panel rounded-2xl p-5">
                <h3 className="mb-3 text-sm font-bold text-white">
                  نمودار رادار مقایسه ۶ معیار کلیدی
                </h3>
                <div className="h-72 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="#334155" />
                      <PolarAngleAxis dataKey="metric" stroke="#cbd5e1" fontSize={11} />
                      <PolarRadiusAxis angle={30} domain={[0, 10]} stroke="#475569" />
                      {panels.map((p) => (
                        <Radar
                          key={p.slug}
                          name={p.name}
                          dataKey={p.slug}
                          stroke={CHART_COLORS[p.slug] || "#818cf8"}
                          fill={CHART_COLORS[p.slug] || "#818cf8"}
                          fillOpacity={p.isSelected ? 0.28 : 0.1}
                          strokeWidth={p.isSelected ? 2.5 : 1.5}
                        />
                      ))}
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="glass-panel rounded-2xl p-5">
                <h3 className="mb-3 text-sm font-bold text-white">
                  نتایج بنچمارک اولیه سرعت (Mbps) و تأخیر (ms)
                </h3>
                <div className="h-52 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={benchmarkChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          borderColor: "#334155",
                          borderRadius: "10px",
                          color: "#fff",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      <Bar dataKey="سرعت (Mbps)" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="پینگ (ms)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          {/* Side-by-side comparison table */}
          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="border-b border-slate-800 px-5 py-4">
              <h3 className="text-sm font-bold text-white">
                ماتریس کامل مقایسه فنی و حقوقی (استخراج مستقیم از GitHub API)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-900/90 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">پنل و ریپو</th>
                    <th className="px-4 py-3 font-medium">معماری / زبان</th>
                    <th className="px-4 py-3 font-medium">ستاره / فورک</th>
                    <th className="px-4 py-3 font-medium">آخرین آپدیت</th>
                    <th className="px-4 py-3 font-medium">Reality بومی</th>
                    <th className="px-4 py-3 font-medium">لایسنس & اجازه ویرایش</th>
                    <th className="px-4 py-3 font-medium">امتیاز وزنی</th>
                    <th className="px-4 py-3 font-medium">اقدام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rankedPanels.map((p) => (
                    <tr
                      key={p.id}
                      className={cn(
                        "transition hover:bg-slate-800/30",
                        p.isSelected && "bg-emerald-500/5"
                      )}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">{p.name}</span>
                          {p.isSelected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              <Award className="h-3 w-3" />
                              انتخاب‌شده
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-ltr text-cyan-400">
                          <a href={p.forkUrl} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1">
                            فورک <ExternalLink className="h-3 w-3" />
                          </a>
                          <span className="text-slate-600">|</span>
                          <a href={p.upstreamUrl} target="_blank" rel="noreferrer" className="text-slate-400 hover:underline">
                            {p.upstreamAuthor}
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 max-w-[210px]">
                        <div className="text-slate-200">{p.language}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                          {p.architecture}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono-ltr text-slate-300">
                        <div className="flex items-center gap-1">
                          <Star className="h-3.5 w-3.5 text-amber-400" />
                          {p.stars.toLocaleString("en-US")}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-slate-400">
                          <GitFork className="h-3.5 w-3.5" />
                          {p.forks.toLocaleString("en-US")}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono-ltr text-slate-300">
                        {p.lastPushDate}
                      </td>
                      <td className="px-4 py-3.5">
                        {p.realitySupported ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" /> دارد
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <XCircle className="h-4 w-4" /> ندارد
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div
                          className={cn(
                            "text-[11px] font-semibold",
                            p.licenseAllowsModify ? "text-emerald-400" : "text-rose-400"
                          )}
                        >
                          {p.licenseName}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {p.licenseAllowsModify
                            ? "ویرایش، برند و اجاره آزاد ✅"
                            : "محدودیت ویرایش/برند ⛔"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono-ltr font-bold text-white">
                        {p.weightedScore}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1.5">
                          {!p.isSelected && (
                            <button
                              onClick={() => selectCore(p.id)}
                              disabled={user?.role !== "super_admin"}
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
                            >
                              انتخاب هسته
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setEditing(p);
                              setBenchForm({
                                benchmarkMbps: p.benchmarkMbps,
                                benchmarkLatencyMs: p.benchmarkLatencyMs,
                                benchmarkRamMb: p.benchmarkRamMb,
                                testedOnReality: p.testedOnReality,
                              });
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                          >
                            <Gauge className="h-3 w-3" /> ثبت بنچمارک
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Deep Pros / Cons Audit Cards */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {rankedPanels.map((p) => {
              const pros = safeJsonArray(p.prosJson);
              const cons = safeJsonArray(p.consJson);
              return (
                <div
                  key={p.id}
                  className={cn(
                    "glass-panel rounded-2xl p-5 border",
                    p.isSelected ? "border-emerald-500/40" : "border-slate-800"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-base font-bold text-white flex items-center gap-2">
                        {p.name}
                        {p.verdict === "recommended" && (
                          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] text-emerald-300">
                            هسته منتخب نهایی
                          </span>
                        )}
                        {p.verdict === "backup" && (
                          <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[10px] text-indigo-300">
                            پشتیبان قوی (MIT)
                          </span>
                        )}
                        {p.verdict === "conditional" && (
                          <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] text-amber-300">
                            مشروط
                          </span>
                        )}
                        {p.verdict === "rejected" && (
                          <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] text-rose-300">
                            مردود به‌عنوان هسته
                          </span>
                        )}
                      </h4>
                      <p className="mt-1 text-xs text-slate-400">{p.realityNotes}</p>
                    </div>
                  </div>

                  <p className="mt-3 rounded-xl bg-slate-900/70 p-3 text-xs leading-relaxed text-slate-200 border border-slate-800/80">
                    {p.auditSummary}
                  </p>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-2 text-xs font-semibold text-emerald-400">
                        نقاط قوت
                      </div>
                      <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-300">
                        {pros.map((item, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="mb-2 text-xs font-semibold text-rose-400">
                        محدودیت‌ها و ریسک‌ها
                      </div>
                      <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-300">
                        {cons.map((item, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Benchmark Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveBenchmark}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0f172a] p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-bold text-white">
              ثبت نتایج تست لوکال — {editing.name}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">سرعت (Mbps)</label>
                <input
                  type="number"
                  value={benchForm.benchmarkMbps}
                  onChange={(e) =>
                    setBenchForm((s) => ({ ...s, benchmarkMbps: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">پینگ (ms)</label>
                <input
                  type="number"
                  value={benchForm.benchmarkLatencyMs}
                  onChange={(e) =>
                    setBenchForm((s) => ({
                      ...s,
                      benchmarkLatencyMs: Number(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">مصرف RAM (MB)</label>
              <input
                type="number"
                value={benchForm.benchmarkRamMb}
                onChange={(e) =>
                  setBenchForm((s) => ({ ...s, benchmarkRamMb: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={benchForm.testedOnReality}
                onChange={(e) =>
                  setBenchForm((s) => ({ ...s, testedOnReality: e.target.checked }))
                }
                className="accent-emerald-500"
              />
              <span>تست عملی با پروتکل Reality انجام شده است</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
              >
                <Save className="h-3.5 w-3.5" /> ذخیره نتایج
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
