"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";

export default function SetupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ token: "", email: "", username: "", password: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError(""); setMessage("");
    const res = await fetch("/api/auth/bootstrap", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "راه‌اندازی ناموفق بود."); setLoading(false); return; }
    setMessage(data.message); setLoading(false);
    setTimeout(() => router.push("/login"), 1200);
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#080d1a] p-4">
      <form onSubmit={submit} className="glass-panel w-full max-w-md space-y-4 rounded-3xl p-7">
        <div className="text-center"><ShieldCheck className="mx-auto h-9 w-9 text-cyan-400" /><h1 className="mt-3 text-lg font-bold text-white">راه‌اندازی یک‌بارمصرف ادمین ارشد</h1><p className="mt-1 text-xs text-slate-400">این صفحه ثبت‌نام عمومی نیست و فقط با توکن تولیدشده روی سرور فعال می‌شود.</p></div>
        {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
        {message && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">{message}</div>}
        <div><label className="mb-1 block text-xs text-slate-400">توکن یک‌بارمصرف</label><input required value={form.token} onChange={(e) => setForm((s) => ({ ...s, token: e.target.value }))} dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr" /></div>
        <div><label className="mb-1 block text-xs text-slate-400">ایمیل</label><input required type="email" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr" /></div>
        <div><label className="mb-1 block text-xs text-slate-400">نام کاربری</label><input required value={form.username} onChange={(e) => setForm((s) => ({ ...s, username: e.target.value }))} dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr" /></div>
        <div><label className="mb-1 block text-xs text-slate-400">رمز قوی (حداقل ۱۲ کاراکتر، حرف و عدد)</label><input required type="password" minLength={12} value={form.password} onChange={(e) => setForm((s) => ({ ...s, password: e.target.value }))} dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono-ltr" /></div>
        <button disabled={loading} className="brand-gradient w-full rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-60">{loading ? "در حال ساخت..." : "ساخت ادمین ارشد"}</button>
        <Link href="/login" className="block text-center text-xs text-cyan-400">بازگشت به ورود</Link>
      </form>
    </div>
  );
}
