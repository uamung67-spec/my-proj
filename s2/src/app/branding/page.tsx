"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Palette,
  Save,
  ShieldCheck,
  ExternalLink,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBrand, type BrandConfig } from "@/components/BrandContext";
import { QrCodeSvg } from "@/components/QrCodeSvg";

export default function BrandingPage() {
  const { brand, setBrand, user } = useBrand();
  const [form, setForm] = useState<BrandConfig>(brand);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    setForm(brand);
  }, [brand]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ذخیره تنظیمات برند.");
        return;
      }
      setBrand(data.branding);
      setMsg("تنظیمات برند ذخیره و بلافاصله روی کل پنل و صفحه ساب اعمال شد (بدون نیاز به ویرایش کد!).");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="برندینگ سفیدبرچسب و قالب صفحه ساب"
      subtitle="نام برند، لوگو، رنگ‌ها، دامنه ساب و پیشوند remark کانفیگ‌ها بدون نیاز به ویرایش کد"
      actions={
        <Link
          href="/sub/parsa-sara-demo"
          target="_blank"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-cyan-300 hover:border-slate-500"
        >
          <span>مشاهده صفحه ساب واقعی</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* Form */}
        <form onSubmit={handleSave} className="glass-panel rounded-2xl p-6 space-y-5 xl:col-span-3">
          {msg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{msg}</span>
            </div>
          )}
          {err && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {err}
            </div>
          )}
          {user?.role !== "super_admin" && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <Lock className="h-4 w-4 shrink-0" />
              <span>برای ذخیره تغییرات سراسری برند، با حساب ادمین ارشد وارد شوید.</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-slate-300">نام برند مرکزی</label>
              <input
                required
                value={form.brandName}
                onChange={(e) => setForm((s) => ({ ...s, brandName: e.target.value }))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-300">پیشوند نام کانفیگ (Remark)</label>
              <input
                required
                value={form.remarkPrefix}
                onChange={(e) => setForm((s) => ({ ...s, remarkPrefix: e.target.value }))}
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white font-mono-ltr"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-slate-300">شعار / توضیح کوتاه</label>
            <input
              required
              value={form.brandTagline}
              onChange={(e) => setForm((s) => ({ ...s, brandTagline: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-slate-300">آدرس تصویر لوگو (اختیاری)</label>
              <input
                value={form.logoUrl}
                onChange={(e) => setForm((s) => ({ ...s, logoUrl: e.target.value }))}
                placeholder="https://example.com/logo.png"
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white font-mono-ltr"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-300">آیکون پیش‌فرض لوگو</label>
              <select
                value={form.logoGlyph}
                onChange={(e) => setForm((s) => ({ ...s, logoGlyph: e.target.value }))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white"
              >
                <option value="shield">سپر امنیتی (Shield)</option>
                <option value="zap">صاعقه (Zap)</option>
                <option value="globe">کره شبکه (Globe)</option>
                <option value="server">سرور (Server)</option>
                <option value="layers">لایه‌ها (Layers)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { key: "primaryColor", label: "رنگ اصلی" },
              { key: "secondaryColor", label: "رنگ دوم" },
              { key: "accentColor", label: "رنگ تاکیدی" },
            ].map((item) => {
              const k = item.key as "primaryColor" | "secondaryColor" | "accentColor";
              return (
                <div key={item.key}>
                  <label className="mb-1.5 block text-xs text-slate-300">{item.label}</label>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5">
                    <input
                      type="color"
                      value={form[k]}
                      onChange={(e) => setForm((s) => ({ ...s, [k]: e.target.value }))}
                      className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                    />
                    <span className="font-mono-ltr text-[11px] text-slate-300">{form[k]}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-slate-300">دامنه صفحه اشتراک (Sub)</label>
              <input
                required
                value={form.subDomain}
                onChange={(e) => setForm((s) => ({ ...s, subDomain: e.target.value }))}
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white font-mono-ltr"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-300">تلگرام پشتیبانی</label>
              <input
                value={form.supportTelegram}
                onChange={(e) => setForm((s) => ({ ...s, supportTelegram: e.target.value }))}
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white font-mono-ltr"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-slate-300">عنوان تب مرورگر صفحه ساب</label>
            <input
              required
              value={form.subPageTitle}
              onChange={(e) => setForm((s) => ({ ...s, subPageTitle: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-slate-300">پیام خوش‌آمد به کاربر نهایی</label>
            <textarea
              rows={2}
              required
              value={form.subWelcomeText}
              onChange={(e) => setForm((s) => ({ ...s, subWelcomeText: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="brand-gradient inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-lg transition hover:opacity-95 disabled:opacity-60"
            style={{ background: `linear-gradient(135deg, ${form.primaryColor}, ${form.secondaryColor})` }}
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "در حال ذخیره..." : "ذخیره و اعمال زنده روی پنل و صفحه ساب"}</span>
          </button>
        </form>

        {/* Live Subscription Preview Card */}
        <div className="xl:col-span-2 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Palette className="h-4.5 w-4.5 text-cyan-400" />
            <span>پیش‌نمایش زنده صفحه ساب مشتری</span>
          </div>

          <div className="rounded-3xl border border-slate-700/80 bg-[#0b1120] overflow-hidden shadow-2xl">
            {/* Fake browser bar */}
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-4 py-2 text-[10px] text-slate-400">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              </div>
              <span className="truncate font-mono-ltr text-slate-300 max-w-[200px]">
                https://{form.subDomain}/sub/...
              </span>
              <span className="truncate max-w-[100px]">{form.brandName}</span>
            </div>

            {/* Branded Body */}
            <div className="p-6 space-y-5">
              <div className="flex items-center gap-3.5">
                {form.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.logoUrl}
                    alt={form.brandName}
                    className="h-12 w-12 rounded-2xl object-cover ring-1 ring-white/20"
                  />
                ) : (
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-2xl shadow-lg"
                    style={{ background: `linear-gradient(135deg, ${form.primaryColor}, ${form.secondaryColor})` }}
                  >
                    <ShieldCheck className="h-6 w-6 text-white" />
                  </div>
                )}
                <div>
                  <div className="text-base font-extrabold text-white">{form.brandName}</div>
                  <div className="text-[11px] text-slate-400">{form.subPageTitle}</div>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-300">{form.subWelcomeText}</p>

              <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 space-y-2">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">حجم باقی‌مانده</span>
                  <span className="font-bold text-white">103.5 GB / 150 GB</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full w-1/3 rounded-full"
                    style={{ background: `linear-gradient(90deg, ${form.primaryColor}, ${form.secondaryColor})` }}
                  />
                </div>
              </div>

              <div className="flex justify-center">
                <QrCodeSvg value={`https://${form.subDomain}/api/sub/demo/raw`} size={135} />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-300">
                نمونه نام کانفیگ داخل اپ v2rayNG:
                <div className="mt-1 font-mono-ltr font-bold" style={{ color: form.accentColor }}>
                  {form.remarkPrefix} | DE-FRA-1 | Ali
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
