"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, Eye, EyeOff, ArrowLeft, KeyRound, AlertCircle, Send, Copy, Check } from "lucide-react";
import { useBrand } from "@/components/BrandContext";

export default function LoginPage() {
  const router = useRouter();
  const { brand, user, refreshAuth } = useBrand();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const [forceChange, setForceChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [contact, setContact] = useState<{ configured: boolean; value: string; href: string | null } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (user?.mustChangePassword) setForceChange(true);
  }, [user]);
  useEffect(() => {
    fetch("/api/contact", { cache: "no-store" }).then((r) => r.json()).then(setContact).catch(() => {});
  }, []);

  const finishLogin = () => {
    router.push(user?.role === "reseller" && user.resellerId ? `/resellers/${user.resellerId}` : "/");
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password, totpCode: useRecovery ? undefined : totpCode || undefined, recoveryCode: useRecovery ? recoveryCode : undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requires2fa) setRequires2fa(true);
        setError(data.error || "خطا در ورود.");
        setLoading(false);
        return;
      }
      await refreshAuth();
      if (data.mustChangePassword) {
        setCurrentPassword(password);
        setForceChange(true);
      } else {
        router.push(data.user.role === "reseller" && data.user.resellerId ? `/resellers/${data.user.resellerId}` : "/");
        router.refresh();
      }
    } catch {
      setError("ارتباط با سرور برقرار نشد.");
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "تغییر رمز ناموفق بود.");
      setLoading(false);
      return;
    }
    const session = await refreshAuth();
    router.push(session?.role === "reseller" && session.resellerId ? `/resellers/${session.resellerId}` : "/");
    router.refresh();
  };

  const copyContact = async () => {
    if (!contact?.value) return;
    await navigator.clipboard.writeText(contact.value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080d1a] p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/auth-mesh-bg.png" alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080d1a] via-[#080d1a]/65 to-[#080d1a]/80" />

      <div className="relative z-10 grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-800/90 bg-[#0b1120]/90 shadow-2xl backdrop-blur-xl md:grid-cols-5">
        <div className="hidden flex-col justify-between border-l border-slate-800/80 p-8 md:col-span-2 md:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="brand-gradient flex h-11 w-11 items-center justify-center rounded-2xl shadow-lg"><ShieldCheck className="h-6 w-6 text-white" /></div>
              <div><h1 className="text-lg font-extrabold text-white">{brand.brandName}</h1><p className="text-xs text-slate-400">ورود امن به هسته مرکزی</p></div>
            </div>
            <h2 className="mt-8 text-base font-bold leading-relaxed text-white">یک هسته واحد، جداسازی کامل مستأجر و کنترل سهمیه زیرفروشنده‌ها</h2>
            <ul className="mt-5 space-y-3 text-xs text-slate-300">
              <li className="flex items-start gap-2.5"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /><span>بدون ثبت‌نام عمومی — حساب فروشنده فقط توسط ادمین ارشد ساخته می‌شود.</span></li>
              <li className="flex items-start gap-2.5"><KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" /><span>ورود با محدودسازی تلاش، TOTP استاندارد و کد بازیابی؛ بدون رمز پیش‌فرض.</span></li>
              <li className="flex items-start gap-2.5"><Send className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" /><span>خرید پنل تنها از طریق تلگرام شخصی ادمین؛ هیچ پیام خودکاری ارسال نمی‌شود.</span></li>
            </ul>
          </div>
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-[11px] text-slate-400">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-400"><Lock className="h-3.5 w-3.5" /><span>حساب‌ها فقط با تعیین ادمین</span></div>
              <p className="mt-1">درخواست خرید به‌صورت دستی در تلگرام هماهنگ می‌شود.</p>
            </div>
            <Link href="/" className="flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white transition"><span>بازگشت به نمای عمومی و مقایسه پنل‌ها</span><ArrowLeft className="h-3.5 w-3.5" /></Link>
          </div>
        </div>

        <div className="p-6 sm:p-8 md:col-span-3">
          <div className="mb-6 flex items-center justify-between md:hidden">
            <div className="flex items-center gap-2.5"><div className="brand-gradient flex h-9 w-9 items-center justify-center rounded-xl"><ShieldCheck className="h-5 w-5 text-white" /></div><span className="font-bold text-white">{brand.brandName}</span></div>
            <Link href="/" className="text-xs text-cyan-400">داشبورد</Link>
          </div>

          {forceChange || user?.mustChangePassword ? (
            <>
              <h2 className="text-xl font-bold text-white">تغییر اجباری رمز عبور</h2>
              <p className="mt-1 text-xs leading-relaxed text-amber-300">این حساب هنوز از رمز اولیه استفاده می‌کند. برای ادامه، رمز قوی جدید تعیین کنید؛ همهٔ نشست‌های قبلی باطل می‌شوند.</p>
              <form onSubmit={handleChangePassword} className="mt-6 space-y-4">
                {error && <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"><AlertCircle className="h-4 w-4 shrink-0" /><span>{error}</span></div>}
                <div><label className="mb-1.5 block text-xs text-slate-300">رمز فعلی</label><input required type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white font-mono-ltr" /></div>
                <div><label className="mb-1.5 block text-xs text-slate-300">رمز جدید (حداقل ۱۲ کاراکتر، حرف و عدد)</label><input required type="password" minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} dir="ltr" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white font-mono-ltr" /></div>
                <button disabled={loading} className="brand-gradient w-full rounded-xl py-3 text-sm font-bold text-white disabled:opacity-60">{loading ? "در حال تغییر..." : "تغییر رمز و ورود امن"}</button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold text-white">ورود به پنل مدیریت</h2>
              <p className="mt-1 text-xs text-slate-400">حساب عمومی ثبت‌نام ندارد. فقط ادمین ارشد یا فروشندگان تعیین‌شده وارد شوند.</p>

              <div className="mt-5 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-200"><Send className="h-4 w-4" /><span>برای خرید پنل به ادمین پیام بدهید</span></div>
                {contact?.configured ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-slate-950 px-3 py-1.5 font-mono-ltr text-xs text-white">{contact.value}</span>
                    {contact.href && <a href={contact.href} target="_blank" rel="noreferrer" className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950">رفتن به تلگرام</a>}
                    <button onClick={copyContact} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200">{copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "کپی شد" : "کپی آیدی"}</button>
                  </div>
                ) : <p className="mt-1.5 text-[11px] text-slate-400">ادمین هنوز آیدی تلگرام خود را تنظیم نکرده است.</p>}
                <p className="mt-2 text-[10px] text-slate-500">پیامی از طرف سایت ارسال نمی‌شود؛ ارتباط و توافق خرید دستی در تلگرام انجام می‌شود.</p>
              </div>

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {error && <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"><AlertCircle className="h-4 w-4 shrink-0" /><span>{error}</span></div>}
                <div><label className="mb-1.5 block text-xs text-slate-300">ایمیل یا نام کاربری</label><input required value={identifier} onChange={(e) => setIdentifier(e.target.value)} dir="ltr" autoComplete="username" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white font-mono-ltr" /></div>
                <div><label className="mb-1.5 block text-xs text-slate-300">رمز عبور</label><div className="relative"><input required type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" autoComplete="current-password" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 pl-11 text-sm text-white font-mono-ltr" /><button type="button" onClick={() => setShowPw((v) => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">{showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>
                {requires2fa && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                    <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium text-amber-300">تایید دو مرحله‌ای</span><button type="button" onClick={() => setUseRecovery((v) => !v)} className="text-[11px] text-cyan-300">{useRecovery ? "استفاده از کد Authenticator" : "کد بازیابی را ندارم"}</button></div>
                    {useRecovery ? <input value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} dir="ltr" placeholder="XXXX-XXXX-XXXX-XXXX" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-center text-sm text-white font-mono-ltr" /> : <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} maxLength={6} inputMode="numeric" dir="ltr" placeholder="123456" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-center text-lg tracking-widest text-white font-mono-ltr" />}
                  </div>
                )}
                <button type="submit" disabled={loading} className="brand-gradient w-full rounded-xl py-3 text-sm font-bold text-white disabled:opacity-60">{loading ? "در حال احراز هویت..." : "ورود امن به پنل"}</button>
              </form>
              <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">رمزها با scrypt هش می‌شوند. در صورت فراموشی رمز، فقط ادمین سیستم می‌تواند حساب را بازیابی کند.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
