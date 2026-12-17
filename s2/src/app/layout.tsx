import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Vazirmatn, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { db } from "@/db";
import { brandingSettings } from "@/db/schema";
import { BrandProvider, type BrandConfig } from "@/components/BrandContext";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-vazirmatn",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  try {
    const [b] = await db.select().from(brandingSettings).limit(1);
    return {
      title: b ? `${b.brandName} — ${b.brandTagline}` : "هسته‌پنل — مدیریت مولتی‌لوکیشن و زیرفروشنده",
      description:
        "پنل مرکزی مقایسه ۴ هسته گیت‌هاب، مدیریت سرورهای مولتی‌لوکیشن، سیستم اجاره زیرفروشنده و پورتال اشتراک سفیدبرچسب.",
    };
  } catch {
    return {
      title: "هسته‌پنل — مدیریت مولتی‌لوکیشن و زیرفروشنده",
      description: "پنل مرکزی مولتی‌لوکیشن و اجاره به زیرفروشنده",
    };
  }
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  let initialBrand: BrandConfig = {
    brandName: "هسته‌پنل",
    brandTagline: "مدیریت یکپارچه مولتی‌لوکیشن و اجاره زیرفروشنده",
    logoUrl: "",
    logoGlyph: "shield",
    primaryColor: "#6366F1",
    secondaryColor: "#06B6D4",
    accentColor: "#10B981",
    subDomain: "sub.hastepanel.example",
    subPageTitle: "پورتال اشتراک هوشمند هسته‌پنل",
    subWelcomeText: "لینک اشتراک اختصاصی شما آماده است.",
    remarkPrefix: "HastePanel",
    supportTelegram: "@HasteSupport",
  };

  try {
    const [b] = await db.select().from(brandingSettings).limit(1);
    if (b) {
      initialBrand = {
        brandName: b.brandName,
        brandTagline: b.brandTagline,
        logoUrl: b.logoUrl ?? "",
        logoGlyph: b.logoGlyph,
        primaryColor: b.primaryColor,
        secondaryColor: b.secondaryColor,
        accentColor: b.accentColor,
        subDomain: b.subDomain,
        subPageTitle: b.subPageTitle,
        subWelcomeText: b.subWelcomeText,
        remarkPrefix: b.remarkPrefix,
        supportTelegram: b.supportTelegram,
      };
    }
  } catch {
    // Fallback if DB is bootstrapping
  }

  return (
    <html
      lang="fa"
      dir="rtl"
      className={`${vazirmatn.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#080d1a] text-slate-100 antialiased">
        <BrandProvider initialBrand={initialBrand}>{children}</BrandProvider>
      </body>
    </html>
  );
}
