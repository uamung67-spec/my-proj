"use client";

import { useState } from "react";
import { BrandLogo, LogoMark, LogoWordmark, type LogoVariant } from "./Logo";
import { BRAND_COLORS, WORDMARK_SUBTITLE } from "./logo-geometry";

type TabId = "identity" | "variants" | "icons" | "products" | "palette";

const TABS: { id: TabId; label: string }[] = [
  { id: "identity", label: "هویت اصلی (Flat & 3D)" },
  { id: "variants", label: "نسخه‌ها و تک‌رنگ" },
  { id: "icons", label: "فاوآیکون و ابعاد کوچک" },
  { id: "products", label: "هویت محصولات زیرمجموعه" },
  { id: "palette", label: "پالت رنگ و دانلود" },
];

export function LogoShowcase() {
  const [tab, setTab] = useState<TabId>("identity");

  return (
    <div className="space-y-8">
      <div role="tablist" aria-label="بخش‌های هویت بصری" className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={tab === item.id ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "identity" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card flex flex-col items-center justify-center gap-6 p-10 text-center" style={{ background: BRAND_COLORS.deepNavy }}>
            <p className="text-xs text-muted">نسخه رسمی روی پس‌زمینه تیره (Stacked + DIGITAL STUDIO)</p>
            <BrandLogo height={58} layout="stacked" subtitle variant="full" />
            <p className="max-w-sm text-xs leading-6 text-muted">
              ترکیب‌نشان رسمی SONIC: نماد S از دو نوار درهم‌تنیده، همراه با نوشته SONIC.
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-6 rounded-[var(--r-card)] border border-ink/15 p-10 text-center" style={{ background: BRAND_COLORS.softWhite }}>
            <p className="text-xs" style={{ color: BRAND_COLORS.sonicBlue }}>نسخه رسمی روی پس‌زمینه روشن (Light Background)</p>
            <BrandLogo height={58} layout="stacked" subtitle variant="light" />
            <p className="max-w-sm text-xs leading-6" style={{ color: "#3b5875" }}>
              همان هندسه دقیق بدون سایه و بدون افکت، بهینه برای اسناد رسمی، سربرگ، کارت ویزیت و محیط‌های روشن.
            </p>
          </div>

          <div className="card flex flex-wrap items-center justify-around gap-8 p-8">
            <div className="flex flex-col items-center gap-3">
              <BrandLogo height={44} layout="horizontal" variant="full" />
              <span className="text-xs text-muted">افقی (Horizontal)</span>
            </div>
            <div className="flex flex-col items-center gap-3">
              <BrandLogo height={44} layout="horizontal" subtitle variant="full" />
              <span className="text-xs text-muted">افقی با زیرعنوان DIGITAL STUDIO</span>
            </div>
            <div className="flex flex-col items-center gap-3">
              <LogoMark size={64} variant="full" />
              <span className="text-xs text-muted">نماد مستقل (Symbol Only)</span>
            </div>
            <div className="flex flex-col items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/hero/sonic-loop.webp" alt="3D Motion Identity — Sonic Loop" className="size-20 object-contain" />
              <span className="text-xs text-muted">نسخه نمایشی سه‌بعدی (3D Motion)</span>
            </div>
          </div>

          <div className="card flex flex-col justify-center gap-4 p-8">
            <h2 className="text-lg font-extrabold">منطق طراحی</h2>
            <ul className="space-y-2.5 text-sm leading-7 text-muted">
              <li>• <strong className="text-ink">دو نوار، یک S:</strong> دو نوار یکسان که هرکدام چرخش ۱۸۰ درجه دیگری است و با هم حرف S را می‌سازند.</li>
              <li>• <strong className="text-ink">فضای منفی:</strong> فاصله میان دو نوار باز می‌ماند تا نماد در اندازه کوچک هم خوانا باشد.</li>
              <li>• <strong className="text-ink">تای نوار:</strong> سطح تیره‌تر، خم شدن نوار را بدون سایه و افکت نشان می‌دهد و در نسخه تک‌رنگ حذف می‌شود.</li>
              <li>• <strong className="text-ink">نوشته SONIC:</strong> حروف ضخیم با S مورب، O گرد با بازتاب داخلی و برش زاویه‌دار C.</li>
              <li>• <strong className="text-ink">هماهنگی با Hero:</strong> آبجکت سه‌بعدی صفحه اصلی فرم جداگانه‌ای دارد و در ایده نوار پیوسته و رنگ با نماد مشترک است.</li>
            </ul>
          </div>
        </div>
      )}

      {tab === "variants" && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              { title: "رنگی (اصلی)", bg: BRAND_COLORS.deepNavy, variant: "full" as LogoVariant },
              { title: "مخصوص پس‌زمینه روشن", bg: BRAND_COLORS.softWhite, variant: "light" as LogoVariant },
              { title: "تک‌رنگ سفید", bg: "#07182c", variant: "white" as LogoVariant },
              { title: "تک‌رنگ مشکی", bg: "#ffffff", variant: "black" as LogoVariant },
              { title: "تک‌رنگ آبی برند", bg: "#eaf2fa", variant: "monochrome" as LogoVariant, monoColor: BRAND_COLORS.sonicBlue },
              { title: "تک‌رنگ روی زمینه رنگی", bg: BRAND_COLORS.sonicBlue, variant: "monochrome" as LogoVariant, monoColor: "#ffffff" },
            ] as const
          ).map((item) => (
            <div key={item.title} className="overflow-hidden rounded-[var(--r-card)] border border-ink/15">
              <div className="flex flex-col items-center justify-center gap-3 p-10" style={{ background: item.bg }}>
                <BrandLogo
                  height={44}
                  layout="stacked"
                  variant={item.variant}
                  monoColor={"monoColor" in item ? item.monoColor : undefined}
                />
              </div>
              <div className="bg-surface/60 px-4 py-3 text-center text-xs font-semibold">{item.title}</div>
            </div>
          ))}
        </div>
      )}

      {tab === "icons" && (
        <div className="space-y-6">
          <div className="card p-8">
            <h2 className="text-lg font-extrabold">نماد در ابعاد واقعی</h2>
            <p className="mt-1 text-sm text-muted">از فاوآیکون ۱۶ پیکسلی تا ۱۲۸ پیکسل.</p>
            <div className="mt-6 flex flex-wrap items-end justify-around gap-8" dir="ltr">
              {[16, 32, 64, 128].map((s) => (
                <div key={s} className="flex flex-col items-center gap-2">
                  <div className="rounded-lg p-3" style={{ background: BRAND_COLORS.deepNavy }}>
                    <LogoMark size={s} variant="full" />
                  </div>
                  <span className="text-xs text-muted">{s}×{s}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-8">
            <h2 className="text-lg font-extrabold">آیکون اپلیکیشن و فاوآیکون (App Icon & Favicon)</h2>
            <div className="mt-6 flex flex-wrap items-center justify-around gap-8" dir="ltr">
              <div className="flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/app-icon-dark-192.png" alt="SONIC App Icon Dark" width={96} height={96} className="rounded-[22px] shadow-xl" />
                <span className="text-xs text-muted">Deep Navy</span>
              </div>
              <div className="flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/app-icon-blue-512.png" alt="SONIC App Icon Blue" width={96} height={96} className="rounded-[22px] shadow-xl" />
                <span className="text-xs text-muted">Electric Blue</span>
              </div>
              <div className="flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/app-icon-light-512.png" alt="SONIC App Icon Light" width={96} height={96} className="rounded-[22px] shadow-xl" />
                <span className="text-xs text-muted">White</span>
              </div>
              <div className="flex flex-col items-center gap-3">
                <div className="grid size-24 place-items-center rounded-[22px] border border-ink/15" style={{ background: BRAND_COLORS.deepNavy }}>
                  <LogoMark size={54} variant="white" />
                </div>
                <span className="text-xs text-muted">Monochrome White</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "products" && (
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { name: "SONIC", sub: "DIGITAL STUDIO", role: "برند مادر — استودیوی محصولات دیجیتال", accent: BRAND_COLORS.sonicBlue, badge: "SONIC BLUE", monoColor: undefined },
            { name: "SONIC FARMER", sub: "FARMER", role: "محصول زیرمجموعه", accent: BRAND_COLORS.farmerRed, badge: "FARMER RED", monoColor: BRAND_COLORS.farmerRed },
            { name: "SONIC ORDER MAKER", sub: "ORDER MAKER", role: "محصول زیرمجموعه", accent: BRAND_COLORS.orderTeal, badge: "ORDER TEAL", monoColor: BRAND_COLORS.orderTeal },
          ].map((p) => (
            <div key={p.name} className="card flex flex-col items-center gap-4 p-8 text-center">
              <span className="rounded-full border px-3 py-1 text-[11px] font-bold" style={{ borderColor: `${p.accent}88`, color: p.accent }}>
                {p.badge}
              </span>
              <LogoMark size={60} variant={p.monoColor ? "monochrome" : "full"} monoColor={p.monoColor} />
              <LogoWordmark height={18} variant={p.monoColor ? "monochrome" : "full"} color={p.monoColor} />
              <p className="text-xs font-bold tracking-[0.28em]" dir="ltr" style={{ color: p.monoColor ?? "#8fa9c2" }}>{p.sub}</p>
              <p className="text-xs text-muted">{p.role} — با حفظ کامل هندسه نماد مادر SONIC</p>
            </div>
          ))}
        </div>
      )}

      {tab === "palette" && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className="card p-6">
            <h2 className="text-lg font-extrabold">پالت رسمی رنگ برند</h2>
            <div className="mt-5 divide-y divide-ink/10">
              {[
                { name: "Deep Navy", hex: BRAND_COLORS.deepNavy, use: "پس‌زمینه تیره و محیط نمایش" },
                { name: "Sonic Blue", hex: BRAND_COLORS.sonicBlue, use: "رنگ اصلی برند و نماد" },
                { name: "Electric Blue", hex: BRAND_COLORS.electricBlue, use: "تأکید بصری و نسخه‌های دیجیتال" },
                { name: "Order Teal", hex: BRAND_COLORS.orderTeal, use: "رنگ مکمل برند و محصول Order Maker" },
                { name: "Soft White", hex: BRAND_COLORS.softWhite, use: "نسخه روشن و خوانایی متن" },
                { name: "Farmer Red", hex: BRAND_COLORS.farmerRed, use: "هویت فرعی محصول Farmer (محدود)" },
              ].map((c) => (
                <div key={c.name} className="flex items-center justify-between gap-4 py-3.5 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="size-9 shrink-0 rounded-xl border border-ink/20" style={{ background: c.hex }} />
                    <div>
                      <p className="font-bold">{c.name}</p>
                      <p className="text-xs text-muted">{c.use}</p>
                    </div>
                  </div>
                  <code className="text-xs font-bold" dir="ltr">{c.hex.toUpperCase()}</code>
                </div>
              ))}
            </div>
          </div>

          <div className="card flex flex-col justify-between gap-5 p-6">
            <div>
              <h2 className="text-lg font-extrabold">فایل‌های وکتور و دانلود مستقیم</h2>
              <p className="mt-1 text-xs leading-6 text-muted">
                فایل‌های SVG برداری و قابل ویرایش‌اند و به هیچ فونتی نیاز ندارند.
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {[
                  { label: "نماد اصلی رنگی (SVG)", href: "/brand/symbol-dark.svg" },
                  { label: "نماد پس‌زمینه روشن (SVG)", href: "/brand/symbol-light.svg" },
                  { label: "نماد تک‌رنگ سفید (SVG)", href: "/brand/symbol-white.svg" },
                  { label: "نماد تک‌رنگ مشکی (SVG)", href: "/brand/symbol-black.svg" },
                  { label: "نوشته SONIC روشن (SVG)", href: "/brand/wordmark-white.svg" },
                  { label: "نوشته SONIC مشکی (SVG)", href: "/brand/wordmark-black.svg" },
                  { label: "لوگوی افقی شفاف ۱۶۰۰ پیکسل (PNG)", href: "/brand/logo-horizontal-dark.png" },
                  { label: "لوگوی افقی تیره (SVG)", href: "/brand/logo-horizontal-dark.svg" },
                  { label: "لوگوی افقی روشن (SVG)", href: "/brand/logo-horizontal-light.svg" },
                  { label: "لوگوی عمودی + DIGITAL STUDIO تیره (SVG)", href: "/brand/logo-stacked-dark.svg" },
                  { label: "لوگوی عمودی + DIGITAL STUDIO روشن (SVG)", href: "/brand/logo-stacked-light.svg" },
                  { label: "لوگوی تک‌رنگ سفید افقی (SVG)", href: "/brand/logo-horizontal-white.svg" },
                  { label: "لوگوی تک‌رنگ مشکی افقی (SVG)", href: "/brand/logo-horizontal-black.svg" },
                  { label: "نماد شفاف ۵۱۲×۵۱۲ (PNG)", href: "/brand/symbol-512.png" },
                  { label: "آیکون اپلیکیشن ۵۱۲×۵۱۲ (PNG)", href: "/brand/app-icon-dark-512.png" },
                ].map((f) => (
                  <li key={f.href}>
                    <a href={f.href} download className="btn btn-ghost btn-sm w-full justify-between" dir="ltr">
                      <span>{f.label}</span>
                      <span className="text-secondary">↓</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-muted">زیرعنوان رسمی نسخه کامل: {WORDMARK_SUBTITLE}</p>
          </div>
        </div>
      )}
    </div>
  );
}
