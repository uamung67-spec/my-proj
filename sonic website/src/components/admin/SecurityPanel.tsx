"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { faDateTime } from "@/lib/utils";
import { api, PageHeader, useUI } from "./ui";

type Me = { email: string; name: string; role: string; totpEnabled: boolean };
type Session = { id: number; ip: string; userAgent: string; createdAt: Date; current: boolean };
type User = { id: number; name: string; email: string; role: string; lastLoginAt: Date | null; self: boolean };

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="a-card p-5">
      <h2 className="mb-4 font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function SecurityPanel({ me, sessions, users }: { me: Me; sessions: Session[]; users: User[] | null }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [totp, setTotp] = useState<{ secret: string; qr: string } | null>(null);

  const act = async (body: Record<string, unknown>, message?: string) => {
    try {
      const result = await api<Record<string, string>>("/api/admin/security", { body });
      if (message) toast(message);
      router.refresh();
      return result;
    } catch (e) {
      toast((e as Error).message, "error");
      return null;
    }
  };

  const formAction = (action: string, message: string) => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (await act({ action, ...Object.fromEntries(new FormData(form).entries()) }, message)) form.reset();
  };

  return (
    <>
      <PageHeader title="امنیت و حساب کاربری" description={`${me.name} · ${me.email}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="تغییر رمز عبور">
          <form onSubmit={formAction("password", "رمز تغییر کرد و سایر نشست‌ها بسته شد.")} className="space-y-3">
            <input type="password" name="currentPassword" required placeholder="رمز فعلی" className="a-input" autoComplete="current-password" aria-label="رمز فعلی" />
            <input type="password" name="newPassword" required placeholder="رمز جدید (حداقل ۱۰ نویسه)" className="a-input" autoComplete="new-password" aria-label="رمز جدید" />
            <button type="submit" className="a-btn a-btn-primary">ذخیره رمز جدید</button>
          </form>
        </Panel>

        <Panel title="ورود دومرحله‌ای (TOTP)">
          {me.totpEnabled ? (
            <form onSubmit={formAction("totp-disable", "ورود دومرحله‌ای غیرفعال شد.")} className="space-y-3">
              <p className="flex items-center gap-2 text-sm text-emerald-300"><Icon name="shield" size={18} /> فعال است.</p>
              <input type="password" name="password" required placeholder="رمز عبور" className="a-input" aria-label="رمز عبور" />
              <input name="code" required placeholder="کد ۶ رقمی" inputMode="numeric" dir="ltr" className="a-input" aria-label="کد ۶ رقمی" />
              <button type="submit" className="a-btn a-btn-danger">غیرفعال‌سازی</button>
            </form>
          ) : totp ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const code = new FormData(e.currentTarget).get("code");
                if (await act({ action: "totp-enable", code }, "ورود دومرحله‌ای فعال شد.")) setTotp(null);
              }}
              className="space-y-3"
            >
              <p className="text-sm text-slate-400">QR را با Google Authenticator یا برنامه مشابه اسکن کنید و کد را وارد کنید.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={totp.qr} alt="کد QR ورود دومرحله‌ای" className="rounded-xl bg-white p-2" width={200} height={200} />
              <p dir="ltr" className="break-all rounded-lg bg-[#070b19] p-2 font-mono text-xs">{totp.secret}</p>
              <input name="code" required placeholder="کد ۶ رقمی" inputMode="numeric" dir="ltr" className="a-input" aria-label="کد ۶ رقمی" />
              <button type="submit" className="a-btn a-btn-primary">تأیید و فعال‌سازی</button>
            </form>
          ) : (
            <div className="space-y-3">
              <p className="text-sm leading-7 text-slate-400">برای امنیت بیشتر، ورود دومرحله‌ای را فعال کنید.</p>
              <button type="button" className="a-btn a-btn-primary" onClick={async () => { const r = await act({ action: "totp-start" }); if (r) setTotp({ secret: r.secret, qr: r.qr }); }}>
                شروع فعال‌سازی
              </button>
            </div>
          )}
        </Panel>

        <Panel title="نشست‌های فعال">
          <ul className="space-y-2">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl bg-[#070b19] p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="truncate" dir="ltr">{s.userAgent || "—"}</p>
                  <p className="text-slate-500">{faDateTime(s.createdAt)} · <span dir="ltr">{s.ip}</span></p>
                </div>
                {s.current ? (
                  <span className="text-emerald-300">همین دستگاه</span>
                ) : (
                  <button type="button" className="a-btn a-btn-danger !min-h-8" onClick={() => act({ action: "revoke-session", sessionId: s.id }, "نشست بسته شد.")}>بستن</button>
                )}
              </li>
            ))}
          </ul>
        </Panel>

        {users && (
          <Panel title="مدیران و ویرایشگران">
            <ul className="mb-4 space-y-2">
              {users.map((u) => (
                <li key={u.id} className="flex items-center gap-3 rounded-xl bg-[#070b19] p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{u.name} <span className="text-xs font-normal text-slate-500">({u.role === "owner" ? "مالک" : "ویرایشگر"})</span></p>
                    <p className="truncate text-xs text-slate-500" dir="ltr">{u.email}</p>
                  </div>
                  {!u.self && (
                    <button type="button" className="a-btn a-btn-danger !min-h-8" onClick={async () => { if (await confirm({ title: "حذف کاربر", message: u.email, danger: true, confirmLabel: "حذف" })) await act({ action: "delete-user", userId: u.id }, "کاربر حذف شد."); }}>حذف</button>
                  )}
                </li>
              ))}
            </ul>
            <form onSubmit={formAction("create-user", "کاربر اضافه شد.")} className="grid gap-2 sm:grid-cols-2">
              <input name="name" required placeholder="نام" className="a-input" aria-label="نام" />
              <input name="email" type="email" required placeholder="ایمیل" dir="ltr" className="a-input" aria-label="ایمیل" />
              <input name="password" type="password" required placeholder="رمز اولیه" className="a-input" autoComplete="new-password" aria-label="رمز اولیه" />
              <select name="role" className="a-input" aria-label="نقش">
                <option value="editor">ویرایشگر</option>
                <option value="owner">مالک</option>
              </select>
              <button type="submit" className="a-btn a-btn-primary sm:col-span-2">افزودن کاربر</button>
            </form>
          </Panel>
        )}

        {users && (
          <Panel title="نسخه پشتیبان">
            <p className="mb-3 text-sm leading-7 text-slate-400">خروجی JSON از محتوا، تنظیمات و درخواست‌ها (بدون حساب‌ها و خود فایل‌ها).</p>
            <a href="/api/admin/backup" className="a-btn">
              <Icon name="download" size={15} />
              دریافت نسخه پشتیبان
            </a>
          </Panel>
        )}
      </div>
    </>
  );
}
