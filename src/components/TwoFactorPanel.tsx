"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Copy, Check } from "lucide-react";
import { QrCodeSvg } from "./QrCodeSvg";

type Status = { enabled: boolean; pendingSetup: boolean; recoveryCodesRemaining: number };
type Setup = { secret: string; otpauthUrl: string; recoveryCodes: string[] };

export function TwoFactorPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [disabling, setDisabling] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/security/2fa", { cache: "no-store" });
    if (res.ok) setStatus(await res.json());
  }, []);
  useEffect(() => {
    let active = true;
    fetch("/api/security/2fa", { cache: "no-store" })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => { if (active && data) setStatus(data); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const startSetup = async () => {
    setBusy(true); setError(""); setMessage(""); setSetup(null);
    const res = await fetch("/api/security/2fa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setup" }) });
    const data = await res.json();
    if (res.ok) setSetup(data); else setError(data.error || "راه‌اندازی ناموفق بود.");
    setBusy(false);
  };
  const enable = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    const res = await fetch("/api/security/2fa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "enable", code }) });
    const data = await res.json();
    if (res.ok) { setMessage("2FA با موفقیت فعال شد."); setSetup(null); setCode(""); await load(); } else setError(data.error || "کد نامعتبر است.");
    setBusy(false);
  };
  const disable = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    const res = await fetch("/api/security/2fa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "disable", password, code: disableCode }) });
    const data = await res.json();
    if (res.ok) { setMessage("2FA غیرفعال شد و نشست‌ها تمدید شدند."); setDisabling(false); setPassword(""); setDisableCode(""); await load(); } else setError(data.error || "عملیات ناموفق بود.");
    setBusy(false);
  };
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); };

  return (
    <div className="glass-panel rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white"><KeyRound className="h-4 w-4 text-amber-400" /><span>تایید دو مرحله‌ای (TOTP استاندارد)</span></h3>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${status?.enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-700 text-slate-200"}`}>{status?.enabled ? "فعال" : "غیرفعال"}</span>
      </div>
      {message && <div className="rounded-lg bg-emerald-500/10 p-2 text-[11px] text-emerald-300">{message}</div>}
      {error && <div className="rounded-lg bg-rose-500/10 p-2 text-[11px] text-rose-300">{error}</div>}
      {!status?.enabled && !setup && (
        <>
          <p className="text-[11px] leading-relaxed text-slate-400">secret به‌صورت رمزنگاری‌شده ذخیره می‌شود و فقط یک‌بار نمایش داده می‌شود. کدها یک‌بارمصرف و مقاوم در برابر بازپخش هستند.</p>
          <button onClick={startSetup} disabled={busy} className="brand-gradient w-full rounded-xl py-2.5 text-xs font-bold text-white disabled:opacity-60">{busy ? "در حال آماده‌سازی..." : status?.pendingSetup ? "تولید setup جدید" : "راه‌اندازی 2FA"}</button>
        </>
      )}
      {setup && (
        <div className="space-y-3">
          <div className="flex justify-center"><QrCodeSvg value={setup.otpauthUrl} size={170} /></div>
          <div className="rounded-xl bg-slate-900 p-3 text-[11px] space-y-2">
            <div className="flex items-center justify-between gap-2"><span className="font-mono-ltr text-cyan-300 break-all">{setup.secret}</span><button onClick={() => copy(setup.secret)} className="text-slate-300">{copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}</button></div>
            <div className="border-t border-slate-800 pt-2"><div className="mb-1 text-slate-400">کدهای بازیابی (فقط یک‌بار نمایش داده می‌شوند):</div><div className="grid grid-cols-2 gap-1 font-mono-ltr text-[10px] text-white">{setup.recoveryCodes.map((c) => <span key={c}>{c}</span>)}</div></div>
          </div>
          <form onSubmit={enable} className="flex gap-2"><input required value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} inputMode="numeric" placeholder="کد ۶ رقمی" dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-center text-sm text-white font-mono-ltr" /><button disabled={busy} className="shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-white">فعال‌سازی</button></form>
        </div>
      )}
      {status?.enabled && !disabling && (
        <div className="space-y-2 text-[11px] text-slate-400"><p>کدهای بازیابی باقی‌مانده: {status.recoveryCodesRemaining}</p><button onClick={() => setDisabling(true)} className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-rose-300">غیرفعال‌سازی 2FA</button></div>
      )}
      {disabling && (
        <form onSubmit={disable} className="space-y-2">
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="رمز عبور فعلی" dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr" />
          <input required value={disableCode} onChange={(e) => setDisableCode(e.target.value)} placeholder="کد Authenticator یا کد بازیابی" dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-mono-ltr" />
          <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white">تایید غیرفعال‌سازی</button><button type="button" onClick={() => setDisabling(false)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300">انصراف</button></div>
        </form>
      )}
      {!status?.enabled && <div className="flex items-center gap-1.5 text-[10px] text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />سازگار با Google Authenticator، Aegis و 2FAS</div>}
    </div>
  );
}
