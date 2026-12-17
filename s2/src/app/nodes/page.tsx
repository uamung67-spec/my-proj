"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Plus,
  Activity,
  Trash2,
  Cpu,
  HardDrive,
  Server,
  Globe2,
  CheckCircle2,
  AlertTriangle,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { formatGb, formatFaDateTime, cn } from "@/lib/utils";

interface NodeRow {
  id: number;
  name: string;
  code: string;
  country: string;
  countryCode: string;
  flagEmoji: string;
  host: string;
  port: number;
  protocol: string;
  sni: string;
  transportMode?: string;
  xhttpPath?: string;
  xrayInboundTag?: string;
  engineStatus?: string;
  agentReady?: boolean;
  enrolled?: boolean;
  xrayVersion?: string;
  agentLastSeenAt?: string | null;
  status: string;
  cpuPercent: number;
  ramPercent: number;
  bandwidthUsedGb: number;
  bandwidthCapGb: number;
  latencyMs: number;
  activeUsers: number;
  activeConfigCount?: number;
  directConfigCount?: number;
  allLocationConfigCount?: number;
  lastCheckedAt: string;
}

interface EnrollInfo {
  nodeId: number;
  nodeCode: string;
  enrollToken: string;
  panelUrl: string;
  host: string;
  sni: string;
  port: number;
  inboundTag: string;
  expiresAt: string;
}

function shellArg(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export default function NodesPage() {
  const { user } = useBrand();
  const [nodes, setNodes] = useState<NodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pingingId, setPingingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [form, setForm] = useState({
    name: "",
    code: "",
    country: "",
    countryCode: "",
    flagEmoji: "🌐",
    host: "",
    port: 443,
    protocol: "VLESS Reality",
    sni: "www.microsoft.com",
    transportMode: "reality",
    xhttpPath: "/",
    xrayInboundTag: "vless-reality-in",
    bandwidthCapGb: 20000,
  });
  const [enrollInfo, setEnrollInfo] = useState<EnrollInfo | null>(null);
  const [enrollingId, setEnrollingId] = useState<number | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const loadNodes = useCallback(async () => {
    try {
      const res = await fetch("/api/nodes", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setNodes(data.nodes ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNodes();
  }, [loadNodes]);

  const handlePing = async (id: number) => {
    setPingingId(id);
    setMsg("");
    setErr("");
    try {
      const res = await fetch(`/api/nodes/${id}/ping`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "برای تست پینگ وارد حساب کاربری شوید.");
      } else {
        setNodes((prev) =>
          prev.map((n) => (n.id === id ? { ...n, ...data.node } : n))
        );
        setMsg(`وضعیت ${data.node.code} به‌روزرسانی شد (${data.node.latencyMs}ms).`);
      }
    } finally {
      setPingingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        port: Number(form.port),
        bandwidthCapGb: Number(form.bandwidthCapGb),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "خطا در افزودن نود.");
      return;
    }
    setModalOpen(false);
    setForm({
      name: "",
      code: "",
      country: "",
      countryCode: "",
      flagEmoji: "🌐",
      host: "",
      port: 443,
      protocol: "VLESS Reality",
      sni: "www.microsoft.com",
      transportMode: "reality",
      xhttpPath: "/",
      xrayInboundTag: "vless-reality-in",
      bandwidthCapGb: 20000,
    });
    setMsg(`نود «${data.node.name}» با موفقیت به شبکه مولتی‌لوکیشن اضافه شد.`);
    loadNodes();
  };

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`آیا از حذف نود «${name}» اطمینان دارید؟`)) return;
    const res = await fetch(`/api/nodes/${id}`, { method: "DELETE" });
    if (res.ok) {
      setMsg(`نود ${name} حذف شد.`);
      loadNodes();
    } else {
      const data = await res.json();
      setErr(data.error || "خطا در حذف نود.");
    }
  };

  const handleEnroll = async (id: number) => {
    setEnrollingId(id);
    setMsg("");
    setErr("");
    try {
      const res = await fetch(`/api/nodes/${id}/enroll`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در صدور توکن ثبت‌نام.");
        return;
      }
      setEnrollInfo(data);
      setCopiedCmd(false);
      setCopiedToken(false);
    } finally {
      setEnrollingId(null);
    }
  };

  const installCommand = enrollInfo
    ? `sudo PANEL_URL=${shellArg(enrollInfo.panelUrl)} PUBLIC_HOST=${shellArg(enrollInfo.host)} SNI=${shellArg(enrollInfo.sni)} PORT=${enrollInfo.port} INBOUND_TAG=${shellArg(enrollInfo.inboundTag)} bash /root/sonic-kit/install-xray-node.sh`
    : "";

  const copyInstallCmd = async () => {
    try {
      await navigator.clipboard.writeText(installCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2500);
    } catch {
      setErr("دسترسی به کلیپ‌بورد ممکن نشد؛ دستور را دستی کپی کنید.");
    }
  };

  const copyEnrollToken = async () => {
    if (!enrollInfo) return;
    try {
      await navigator.clipboard.writeText(enrollInfo.enrollToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2500);
    } catch {
      setErr("دسترسی به کلیپ‌بورد ممکن نشد؛ توکن را دستی کپی کنید.");
    }
  };

  const engineLabel = (s?: string) =>
    s === "ready" ? "موتور آماده" : s === "degraded" ? "موتور ناپایدار" : s === "offline" ? "موتور آفلاین" : "پیکربندی‌نشده";

  const onlineCount = nodes.filter((n) => n.agentReady).length;
  const totalUsed = nodes.filter((n) => n.agentReady).reduce((a, b) => a + (b.bandwidthUsedGb || 0), 0);

  return (
    <AppShell
      title="مدیریت مولتی‌لوکیشن و نودها"
      subtitle="هر نود نماینده یک لوکیشن است؛ وضعیت، مصرف و تأخیر تمام نودها از همین هسته مرکزی پایش می‌شود."
      actions={
        user?.role === "super_admin" ? (
          <button
            onClick={() => setModalOpen(true)}
            className="brand-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-lg"
          >
            <Plus className="h-4 w-4" />
            <span>افزودن لوکیشن جدید</span>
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

        {/* Summary ribbon */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Globe2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400">تعداد لوکیشن‌ها</div>
              <div className="text-lg font-extrabold text-white">
                {nodes.length.toLocaleString("fa-IR")} نود ({onlineCount.toLocaleString("fa-IR")} آنلاین)
              </div>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400">ترافیک ثبت‌شدهٔ نودهای متصل</div>
              <div className="text-lg font-extrabold text-white">
                {formatGb(totalUsed)}
              </div>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400">تأخیر شبکهٔ مشتری</div>
              <div className="mt-1 text-xs font-medium leading-6 text-slate-300">بعد از تست از شبکهٔ مشتری · دادهٔ حدسی نداریم</div>
            </div>
          </div>
        </div>

        {/* Node Cards */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-900" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {nodes.map((node) => {
              const bwPct =
                node.bandwidthCapGb > 0
                  ? Math.min(100, Math.round((node.bandwidthUsedGb / node.bandwidthCapGb) * 100))
                  : 0;
              return (
                <div
                  key={node.id}
                  className={cn(
                    "glass-panel rounded-2xl p-5 flex flex-col justify-between border",
                    node.status === "degraded"
                      ? "border-amber-500/35"
                      : node.status === "offline"
                        ? "border-rose-500/35"
                        : "border-slate-800/90"
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-2xl">{node.flagEmoji}</span>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-white">
                            {node.name}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-mono-ltr text-slate-400">
                            <span>{node.code}</span>
                            <span>·</span>
                            <span className="text-cyan-300">{node.protocol}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                            node.status === "online"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : node.status === "degraded"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-rose-500/15 text-rose-300"
                          )}
                        >
                          {node.status === "online" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {node.status === "online"
                            ? "آنلاین"
                            : node.status === "degraded"
                              ? "کند / هشدار"
                              : "آفلاین"}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                            node.engineStatus === "ready"
                              ? "bg-cyan-500/15 text-cyan-300"
                              : "bg-slate-700/60 text-slate-300"
                          )}
                          title={node.xrayVersion ? `Xray ${node.xrayVersion}` : "هنوز Agent متصل نشده"}
                        >
                          <Server className="h-3 w-3" />
                          {node.engineStatus === "ready" && !node.agentReady ? "آخرین گزارش قدیمی است" : engineLabel(node.engineStatus)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 rounded-xl bg-slate-900/80 px-3 py-2 text-[11px] font-mono-ltr text-slate-300 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">HOST:</span>
                        <span className="truncate max-w-[200px]">
                          {node.host}:{node.port}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">SNI:</span>
                        <span className="text-indigo-300 truncate max-w-[200px]">
                          {node.sni}
                        </span>
                      </div>
                    </div>

                    {/* CPU / RAM / BW meters */}
                    <div className="mt-4 space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1 text-slate-400">
                              <Cpu className="h-3 w-3" /> CPU
                            </span>
                            <span className="font-mono-ltr text-white">{node.agentReady ? `${node.cpuPercent}%` : "—"}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                node.cpuPercent > 75 ? "bg-amber-400" : "bg-cyan-400"
                              )}
                              style={{ width: `${node.agentReady ? node.cpuPercent : 0}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">RAM</span>
                            <span className="font-mono-ltr text-white">{node.agentReady ? `${node.ramPercent}%` : "—"}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                node.ramPercent > 80 ? "bg-rose-400" : "bg-indigo-400"
                              )}
                              style={{ width: `${node.agentReady ? node.ramPercent : 0}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">ترافیک ثبت‌شده (تجمعی)</span>
                          <span className="font-mono-ltr text-slate-300">
                            {node.agentReady ? `${formatGb(node.bandwidthUsedGb)} / ${formatGb(node.bandwidthCapGb)}` : "—"}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-400"
                            style={{ width: `${node.agentReady ? bwPct : 0}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3.5 text-xs">
                    <div className="flex flex-col">
                      <span className="font-mono-ltr font-bold text-cyan-300 flex items-center gap-1">
                        <Activity className="h-3.5 w-3.5" />
                        {node.agentReady && node.latencyMs > 0 ? `${node.latencyMs} ms` : "تأخیر: هنوز اندازه‌گیری نشده"}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {node.activeConfigCount ?? 0} کانفیگ ثبت‌شده ·{" "}
                        {formatFaDateTime(node.lastCheckedAt)}
                      </span>
                      <span className="text-[10px] font-mono-ltr text-slate-500">
                        {node.xrayVersion ? `xray ${node.xrayVersion}` : "xray: —"}
                        {node.agentLastSeenAt ? ` · agent ${formatFaDateTime(node.agentLastSeenAt)}` : " · agent: —"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {user?.role === "super_admin" && !node.enrolled && node.transportMode === "reality" && (
                        <button
                          onClick={() => handleEnroll(node.id)}
                          disabled={enrollingId === node.id}
                          className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
                        >
                          {enrollingId === node.id ? "در حال صدور..." : "ثبت‌نام Agent"}
                        </button>
                      )}
                      <button
                        disabled
                        title="سلامت نود فقط از heartbeat واقعی Agent می‌آید"
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                      >
                        {"سلامت: Agent"}
                      </button>
                      {user?.role === "super_admin" && (
                        <button
                          onClick={() => handleDelete(node.id, node.name)}
                          className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400 transition"
                          title="حذف نود"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Node Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0f172a] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">افزودن نود / لوکیشن جدید</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-400">نام فارسی لوکیشن</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                  placeholder="فرانسه — پاریس"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">کد نود (یکتا)</label>
                <input
                  required
                  value={form.code}
                  onChange={(e) => setForm((s) => ({ ...s, code: e.target.value }))}
                  placeholder="FR-PAR-1"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">کشور</label>
                <input
                  required
                  value={form.country}
                  onChange={(e) => setForm((s) => ({ ...s, country: e.target.value }))}
                  placeholder="فرانسه"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">کد کشور</label>
                  <input
                    required
                    maxLength={2}
                    value={form.countryCode}
                    onChange={(e) => setForm((s) => ({ ...s, countryCode: e.target.value }))}
                    placeholder="FR"
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">پرچم</label>
                  <input
                    value={form.flagEmoji}
                    onChange={(e) => setForm((s) => ({ ...s, flagEmoji: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-center text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">دامنه / IP سرور</label>
                <input
                  required
                  value={form.host}
                  onChange={(e) => setForm((s) => ({ ...s, host: e.target.value }))}
                  placeholder="fr1.nodes.example.com"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">پورت</label>
                <input
                  required
                  type="number"
                  value={form.port}
                  onChange={(e) => setForm((s) => ({ ...s, port: Number(e.target.value) }))}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">پروتکل</label>
                <select
                  value={form.protocol}
                  onChange={(e) => setForm((s) => ({ ...s, protocol: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  <option>VLESS Reality</option>
                  <option>Hysteria 2</option>
                  <option>TUIC v5</option>
                  <option>Trojan TLS</option>
                  <option>Shadowsocks 2022</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">SNI</label>
                <input
                  required
                  value={form.sni}
                  onChange={(e) => setForm((s) => ({ ...s, sni: e.target.value }))}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">حالت transport</label>
                <select
                  value={form.transportMode}
                  onChange={(e) => setForm((s) => ({ ...s, transportMode: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  <option value="reality">REALITY مستقیم (سریع)</option>
                  <option value="xhttp_tls">XHTTP + TLS (مسیر CDN)</option>
                </select>
              </div>
              {form.transportMode === "xhttp_tls" && (
                <div>
                  <label className="mb-1 block text-xs text-slate-400">مسیر XHTTP</label>
                  <input
                    required
                    value={form.xhttpPath}
                    onChange={(e) => setForm((s) => ({ ...s, xhttpPath: e.target.value }))}
                    dir="ltr"
                    placeholder="/xh-7f3a"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs text-slate-400">تگ inbound در Xray</label>
                <input
                  required
                  value={form.xrayInboundTag}
                  onChange={(e) => setForm((s) => ({ ...s, xrayInboundTag: e.target.value }))}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr"
                />
              </div>
            </div>
            <p className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
              نود جدید «پیکربندی‌نشده / آفلاین» ساخته می‌شود. کلید Reality روی خود VPS تولید می‌شود و فقط کلید عمومی به پنل می‌آید؛ سپس با دکمه «ثبت‌نام Agent» دستور نصب را بگیرید.
            </p>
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
                ثبت نود جدید
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin-only one-time enrollment token. Never insert it into a shell command. */}
      {enrollInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-xl space-y-4 rounded-2xl border border-slate-700 bg-[#0f172a] p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-white">ثبت امن Agent — {enrollInfo.nodeCode}</h3>
              <button type="button" onClick={() => setEnrollInfo(null)} aria-label="بستن" className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs leading-6 text-amber-200">
              این توکن یک‌بارمصرف است و تا {formatFaDateTime(enrollInfo.expiresAt)} اعتبار دارد. آن را داخل دستور، history، فایل عمومی یا پیام عادی قرار ندهید؛ نصب‌کننده در ترمینال با ورودی مخفی درخواستش می‌کند.
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-200">۱. کپی جداگانهٔ توکن ثبت‌نام</p>
              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 p-2.5">
                <code dir="ltr" className="min-w-0 flex-1 break-all font-mono text-[11px] text-amber-200">{enrollInfo.enrollToken}</code>
                <button type="button" onClick={copyEnrollToken} className="shrink-0 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25">{copiedToken ? "کپی شد ✓" : "کپی توکن"}</button>
              </div>
            </div>
            <p className="text-[11px] leading-6 text-slate-300">۲. سه فایل <bdi className="font-mono">install-xray-node.sh</bdi>، <bdi className="font-mono">sonic-node-agent.sh</bdi> و <bdi className="font-mono">sonic-node-agent.service</bdi> را از پروژه به مسیر <bdi className="font-mono">/root/sonic-kit/</bdi> روی VPS تازهٔ Debian/Ubuntu منتقل کنید. راهنمای کامل: <bdi className="font-mono">docs/STAGE3A-VPS-RUNBOOK.md</bdi>.</p>
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-200">۳. اجرای دستور بدون توکن روی VPS</p>
              <div dir="ltr" className="select-all break-all rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-[11px] text-cyan-300">{installCommand}</div>
            </div>
            {!enrollInfo.panelUrl.startsWith("https://") && <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">این پیش‌نمایش HTTPS پایدار ندارد؛ ابتدا دامنهٔ اصلی پنل را با TLS فعال کنید. نصب‌کننده URL ناامن را رد می‌کند.</p>}
            {/(?:^|\.)example(?:\.|$)/i.test(enrollInfo.host) && <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">آدرس این نود نمونه است. پیش از نصب روی VPS، یک نود تازه با دامنه یا IP عمومی واقعی ثبت کنید.</p>}
            <p className="text-[11px] leading-6 text-slate-400">۴. توکن کپی‌شده را فقط در prompt مخفی VPS paste کنید؛ بعد از نصب و رسیدن heartbeat، در پنل وضعیت Agent را بررسی و اتصال را با یک مشتری آزمایشی تست کنید.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEnrollInfo(null)} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300">بستن</button>
              <button type="button" onClick={copyInstallCmd} className="brand-gradient rounded-xl px-5 py-2 text-xs font-bold text-white">{copiedCmd ? "دستور بدون توکن کپی شد ✓" : "کپی دستور بدون توکن"}</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
