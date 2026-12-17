"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, X } from "lucide-react";

export function ResetResellerPassword({ resellerId, name }: { resellerId: number; name: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [result, setResult] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  function close() {
    if (loading) return;
    setOpen(false); setPassword(""); setResult(null); setError(""); setCopied(false);
  }
  async function reset(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/resellers/${resellerId}/reset-password`, {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ currentPassword: password }),
      });
      const body = await response.json();
      if (!response.ok) { setError(body.error || "بازنشانی انجام نشد."); return; }
      setResult({ username: body.username, temporaryPassword: body.temporaryPassword });
    } catch { setError("پاسخ سرور دریافت نشد. اگر رمز نمایش داده نشد، می‌توانید دوباره آن را بازنشانی کنید."); }
    finally { setPassword(""); setLoading(false); }
  }
  async function copy() {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.temporaryPassword); setCopied(true); }
    catch { setError("کپی خودکار ممکن نبود. رمز را از همین کادر کپی کنید."); }
  }
  return <>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/15"><KeyRound className="h-4 w-4" /> بازنشانی رمز</button>
    {open && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="reset-reseller-title" className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#0f172a] p-6 shadow-xl">
        <header className="flex justify-between gap-3"><h2 id="reset-reseller-title" className="text-base font-bold text-white">بازنشانی رمز «{name}»</h2><button type="button" disabled={loading} onClick={close} aria-label="بستن"><X className="h-5 w-5" /></button></header>
        {error && <p role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs leading-6 text-rose-200">{error}</p>}
        {!result ? <form onSubmit={reset} className="space-y-4">
          <p className="text-xs leading-6 text-slate-300">همهٔ نشست‌های فروشنده باطل می‌شود. فروشنده پس از ورود با رمز موقت باید خودش رمز تازه تعیین کند. کانفیگ‌ها و سهمیه تغییر نمی‌کنند.</p>
          <label className="block text-xs text-slate-300">رمز فعلی ادمین<input required maxLength={128} dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white" /></label>
          <div className="flex justify-end gap-2"><button type="button" disabled={loading} onClick={close} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-white">انصراف</button><button type="submit" disabled={loading} className="brand-gradient rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{loading ? "در حال ثبت…" : "تولید رمز موقت"}</button></div>
        </form> : <div className="space-y-3">
          <p role="status" className="text-xs leading-6 text-emerald-200">رمز موقت ساخته شد. پس از بستن این پنجره دیگر قابل مشاهده نیست؛ آن را از راه امن و به‌صورت دستی به فروشنده برسانید.</p>
          <p className="text-xs text-slate-300">نام کاربری: <bdi>{result.username}</bdi></p>
          <div dir="ltr" className="select-all break-all rounded-xl border border-cyan-500/25 bg-slate-950 p-3 font-mono text-xs text-cyan-200">{result.temporaryPassword}</div>
          <div className="flex justify-end gap-2"><button type="button" onClick={close} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-white">بستن</button><button type="button" onClick={() => void copy()} className="brand-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "کپی شد" : "کپی رمز"}</button></div>
        </div>}
      </section>
    </div>}
  </>;
}
