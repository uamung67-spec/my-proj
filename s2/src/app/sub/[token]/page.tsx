"use client";

import React, { useEffect, useState, use } from "react";
import {
  ShieldCheck,
  Copy,
  Check,
  Download,
  ExternalLink,
  Smartphone,
  Globe2,
  Send,
  Activity,
  Braces,
} from "lucide-react";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { formatFaDate, formatGbRaw, cn } from "@/lib/utils";

interface SubPayload {
  config: {
    id: number;
    clientName: string;
    remark: string;
    subToken: string;
    protocol: string;
    allLocations: boolean;
    allocatedGb: number;
    usedGb: number;
    remainingGb: number;
    usedPercent: number;
    status: string;
    expiresAt: string;
    daysLeft: number;
  };
  brand: {
    name: string;
    pageTitle: string;
    logoUrl: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    welcomeText: string;
    remarkPrefix: string;
    subDomain: string;
    supportTelegram: string;
    isResellerBranded: boolean;
  };
  links: Array<{
    nodeId: number;
    name: string;
    code: string;
    flagEmoji: string;
    country: string;
    protocol: string;
    latencyMs: number;
    status: string;
    remark: string;
    uri: string;
  }>;
  customJsonUrl: string;
  rawSubscriptionUrl: string;
  profileCount: number;
  addressRotation: boolean;
}

export default function SubscriptionPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [data, setData] = useState<SubPayload | null>(null);
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/sub/${token}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json();
          if (d.code === "ENGINE_NOT_PROVISIONED" || d.code === "NO_PROVISIONED_NODES" || d.code === "NO_VALID_PROFILES") {
            setPreparing(true);
            return;
          }
          setError(d.error || "لینک اشتراک معتبر نیست.");
          return;
        }
        const d: SubPayload = await res.json();
        setData(d);
        if (typeof document !== "undefined") {
          document.title = d.brand.pageTitle;
        }
      })
      .catch(() => setError("خطا در دریافت اطلاعات اشتراک."));
  }, [token]);

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (preparing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080d1a] p-6 text-center">
        <div className="glass-panel max-w-md rounded-3xl p-8 space-y-4">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-cyan-400" />
          <h1 className="text-lg font-bold text-white">کانفیگ شما در حال آماده‌سازی است</h1>
          <p className="text-xs leading-relaxed text-slate-400">
            اشتراک شما ثبت شده و تا لحظه‌ای که نود سرویس آماده و کانفیگ در هستهٔ Xray فعال شود، لینک اتصال صادر نخواهد شد. بعد از آماده‌سازی، همین آدرس را در کلاینت خود Update کنید.
          </p>
          {data?.brand.supportTelegram && (
            <a
              href={`https://t.me/${data.brand.supportTelegram.replace(/^@/, "")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs text-slate-200 hover:border-slate-500"
            >
              <Send className="h-4 w-4 text-sky-400" />
              <span>ارتباط با پشتیبانی</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080d1a] p-6 text-center">
        <div className="glass-panel max-w-md rounded-3xl p-8 space-y-3">
          <ShieldCheck className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="text-lg font-bold text-white">لینک اشتراک یافت نشد</h1>
          <p className="text-xs text-slate-400">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080d1a]">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-cyan-400" />
      </div>
    );
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : `https://${data.brand.subDomain}`;
  const rawSubUrl = `${origin}${data.rawSubscriptionUrl}`;
  const customJsonUrl = `${origin}${data.customJsonUrl}`;
  const primary = data.brand.primaryColor;
  const secondary = data.brand.secondaryColor;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#080d1a] py-8 px-4">
      {/* Subtle branded mesh header glow */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[700px] -translate-x-1/2 rounded-full opacity-25 blur-3xl"
        style={{ background: `radial-gradient(circle, ${primary}, ${secondary})` }}
      />

      <div className="relative mx-auto max-w-3xl space-y-6">
        {/* White-label Header */}
        <header className="glass-panel rounded-3xl p-6 sm:p-8 border border-white/10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              {data.brand.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.brand.logoUrl}
                  alt={data.brand.name}
                  className="h-14 w-14 rounded-2xl object-cover ring-2 ring-white/15"
                />
              ) : (
                <div
                  className="flex h-14 w-14 items-center justify-center rounded-2xl shadow-lg"
                  style={{ background: `linear-gradient(135deg, ${primary}, ${secondary})` }}
                >
                  <ShieldCheck className="h-7 w-7 text-white" />
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold text-white">{data.brand.name}</h1>
                  {data.brand.isResellerBranded && (
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-200">
                      برند اختصاصی فروشنده
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  مشترک: <strong className="text-slate-200">{data.config.clientName}</strong> ·{" "}
                  <span className="font-mono-ltr text-cyan-300">{data.brand.subDomain}</span>
                </p>
              </div>
            </div>

            <span
              className={cn(
                "self-start rounded-full px-3.5 py-1.5 text-xs font-bold sm:self-auto",
                data.config.status === "active"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
              )}
            >
              {data.config.status === "active" ? "اشتراک فعال" : "منقضی / قطع‌شده"}
            </span>
          </div>

          <p className="mt-5 text-xs sm:text-sm leading-7 text-slate-300">
            {data.brand.welcomeText}
          </p>
          {data.addressRotation && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-3 py-2 text-[11px] text-cyan-200">
              <Activity className="h-3.5 w-3.5 shrink-0" />
              <span>لینک اشتراک ثابت است؛ ورودی‌های سالم در هر Update به‌صورت چرخشی انتخاب می‌شوند. {data.profileCount} پروفایل آماده است.</span>
            </div>
          )}

          {/* Quota Progress */}
          <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">حجم باقی‌مانده</span>
              <span className="font-bold text-white">
                {formatGbRaw(data.config.remainingGb)} از {formatGbRaw(data.config.allocatedGb)}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${data.config.usedPercent}%`,
                  background: `linear-gradient(90deg, ${primary}, ${secondary})`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>مصرف‌شده: {formatGbRaw(data.config.usedGb)} ({data.config.usedPercent}٪)</span>
              <span>
                انقضا: {formatFaDate(data.config.expiresAt)} (
                {data.config.daysLeft > 0
                  ? `${data.config.daysLeft} روز باقی‌مانده`
                  : "پایان‌یافته"}
                )
              </span>
            </div>
          </div>
        </header>

        {/* QR Code + Universal Import */}
        <section className="glass-panel grid gap-6 rounded-3xl p-6 sm:grid-cols-5 items-center">
          <div className="flex justify-center sm:col-span-2">
            <QrCodeSvg value={rawSubUrl} size={190} />
          </div>
          <div className="space-y-4 sm:col-span-3">
            <div>
              <h2 className="text-base font-bold text-white">لینک اشتراک یکپارچه (Sub Link)</h2>
              <p className="mt-1 text-xs text-slate-400">
                بارکد را اسکن کنید یا لینک زیر را در v2rayNG، Hiddify یا Streisand وارد نمایید.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2.5">
              <span className="flex-1 truncate font-mono-ltr text-[11px] text-cyan-300">
                {rawSubUrl}
              </span>
              <button
                onClick={() => copyText("sub", rawSubUrl)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                style={{ backgroundColor: primary }}
              >
                {copiedKey === "sub" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === "sub" ? "کپی شد" : "کپی"}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <a
                href={`v2rayng://install-sub?url=${encodeURIComponent(rawSubUrl)}&name=${encodeURIComponent(data.brand.name)}`}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-slate-200 hover:border-slate-500 transition"
              >
                <Smartphone className="h-4 w-4 text-cyan-400" />
                <span>افزودن به v2rayNG</span>
              </a>
              <a
                href={`hiddify://install-sub?url=${encodeURIComponent(rawSubUrl)}#${encodeURIComponent(data.brand.name)}`}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-slate-200 hover:border-slate-500 transition"
              >
                <ExternalLink className="h-4 w-4 text-emerald-400" />
                <span>افزودن به Hiddify</span>
              </a>
              <button
                onClick={() => copyText("custom-json", customJsonUrl)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 py-2.5 text-indigo-200 hover:border-indigo-400 transition"
              >
                {copiedKey === "custom-json" ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Braces className="h-4 w-4 text-indigo-300" />
                )}
                <span>{copiedKey === "custom-json" ? "لینک کپی شد" : "کپی ساب Custom برای v2rayN"}</span>
              </button>
              <a
                href={customJsonUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 py-2.5 text-indigo-200 hover:border-indigo-400 transition"
              >
                <Braces className="h-4 w-4 text-indigo-300" />
                <span>دیدن JSON کامل Xray</span>
              </a>
              <a
                href={rawSubUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-slate-200 hover:border-slate-500 transition"
              >
                <Download className="h-4 w-4 text-indigo-400" />
                <span>خروجی خام Base64</span>
              </a>
              <a
                href={`https://t.me/${data.brand.supportTelegram.replace(/^@/, "")}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-slate-200 hover:border-slate-500 transition"
              >
                <Send className="h-4 w-4 text-sky-400" />
                <span>پشتیبانی تلگرام</span>
              </a>
            </div>
          </div>
        </section>

        {/* Branded Locations & Individual Configs */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <Globe2 className="h-4.5 w-4.5" style={{ color: secondary }} />
              <span>سرورها و کانفیگ‌های آماده ({data.links.length.toLocaleString("fa-IR")} لوکیشن)</span>
            </h2>
            <span className="text-[11px] font-mono-ltr text-slate-400">
              Prefix: {data.brand.remarkPrefix}
            </span>
          </div>
          <div className="space-y-3">
            {data.links.map((link) => (
              <div
                key={link.nodeId}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <span>{link.flagEmoji}</span>
                    <span className="truncate">{link.remark}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400 font-mono-ltr">
                    <span>{link.name}</span>
                    <span className="text-cyan-300">{link.protocol}</span>
                    <span className="flex items-center gap-1 text-emerald-400">
                      <Activity className="h-3 w-3" /> {link.latencyMs}ms
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => copyText(`node-${link.nodeId}`, link.uri)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-700 transition"
                >
                  {copiedKey === `node-${link.nodeId}` ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedKey === `node-${link.nodeId}` ? "کپی شد" : "کپی کانفیگ"}</span>
                </button>
              </div>
            ))}
          </div>
        </section>

        <footer className="text-center text-[11px] text-slate-500">
          قدرت‌گرفته از {data.brand.name} · نام برند و قالب این صفحه بدون ویرایش کد از تنظیمات مدیریت قابل تغییر است.
        </footer>
      </div>
    </div>
  );
}
