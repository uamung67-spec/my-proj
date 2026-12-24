"use client";

import { useState, type FormEvent } from "react";
import { LogoMark } from "@/components/brand/Logo";
import { CoreFallback } from "@/components/site/visuals";
import { api } from "./ui";

export function AuthForm({ mode, needsToken }: { mode: "login" | "setup"; needsToken?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsCode, setNeedsCode] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (mode === "setup" && body.password !== body.confirm) {
      setError("تکرار رمز عبور یکسان نیست.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<{ requiresCode?: boolean }>(`/api/admin/auth/${mode}`, { body });
      if (result.requiresCode) {
        setNeedsCode(true);
        setBusy(false);
        return;
      }
      window.location.assign("/admin");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#060a18] p-4">
      <div className="pointer-events-none fixed inset-0 grid place-items-center opacity-25">
        <CoreFallback className="max-w-3xl" />
      </div>
      <form onSubmit={submit} className="a-card relative w-full max-w-md space-y-4 p-7 shadow-2xl">
        <div className="mb-2 flex flex-col items-center gap-3 text-center">
          <LogoMark size={52} />
          <h1 className="text-xl font-black">{mode === "setup" ? "راه‌اندازی پنل SONIC" : "ورود به پنل مدیریت"}</h1>
          {mode === "setup" && <p className="text-sm leading-7 text-slate-400">حساب مالک اصلی را بسازید. این صفحه فقط یک‌بار کار می‌کند.</p>}
        </div>
        {mode === "setup" && (
          <label className="block">
            <span className="a-label">نام</span>
            <input name="name" required className="a-input" autoComplete="name" />
          </label>
        )}
        <label className="block">
          <span className="a-label">ایمیل</span>
          <input name="email" type="email" dir="ltr" required className="a-input" autoComplete="username" readOnly={needsCode} />
        </label>
        <label className="block">
          <span className="a-label">رمز عبور</span>
          <input name="password" type="password" dir="ltr" required className="a-input" autoComplete={mode === "setup" ? "new-password" : "current-password"} readOnly={needsCode} />
          {mode === "setup" && <span className="a-help block">حداقل ۱۰ نویسه، شامل حرف و عدد.</span>}
        </label>
        {mode === "setup" && (
          <label className="block">
            <span className="a-label">تکرار رمز عبور</span>
            <input name="confirm" type="password" dir="ltr" required className="a-input" autoComplete="new-password" />
          </label>
        )}
        {needsToken && (
          <label className="block">
            <span className="a-label">کد راه‌اندازی (ADMIN_SETUP_TOKEN)</span>
            <input name="token" type="password" dir="ltr" required className="a-input" />
          </label>
        )}
        {needsCode && (
          <label className="block">
            <span className="a-label">کد ۶ رقمی برنامه احراز هویت</span>
            <input name="code" inputMode="numeric" dir="ltr" required autoFocus className="a-input text-center text-lg tracking-[0.5em]" maxLength={6} autoComplete="one-time-code" />
          </label>
        )}
        {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
        <button type="submit" className="a-btn a-btn-primary !min-h-11 w-full" disabled={busy}>
          {busy ? "لطفاً صبر کنید…" : mode === "setup" ? "ساخت حساب و ورود" : needsCode ? "تأیید و ورود" : "ورود"}
        </button>
      </form>
    </div>
  );
}
