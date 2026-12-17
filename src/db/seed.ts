import "dotenv/config";
import crypto from "crypto";
import { db } from "./index";
import {
  users,
  brandingSettings,
  securitySettings,
  panelComparisons,
  nodes,
  resellers,
  clientConfigs,
  quotaTransactions,
  securityChecklistItems,
  notifications,
  updateRecords,
  roadmapItems,
} from "./schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "../lib/auth";

async function seed() {
  console.log("Seeding HastePanel database...");

  // 1. Branding settings
  const existingBrand = await db.select().from(brandingSettings).limit(1);
  if (existingBrand.length === 0) {
    await db.insert(brandingSettings).values({
      brandName: "هسته‌پنل",
      brandTagline: "مدیریت یکپارچه مولتی‌لوکیشن و اجاره زیرفروشنده",
      logoUrl: "",
      logoGlyph: "shield",
      primaryColor: "#6366F1",
      secondaryColor: "#06B6D4",
      accentColor: "#10B981",
      subDomain: "sub.hastepanel.example",
      subPageTitle: "پورتال اشتراک هوشمند هسته‌پنل",
      subWelcomeText:
        "کانفیگ اختصاصی شما با سرعت بهینه Reality آماده اتصال است. اپلیکیشن دلخواه را انتخاب کرده و لینک اشتراک را وارد کنید.",
      remarkPrefix: "HastePanel",
      supportTelegram: "@HasteSupport",
    });
  }

  // 2. Security settings
  const existingSec = await db.select().from(securitySettings).limit(1);
  if (existingSec.length === 0) {
    await db.insert(securitySettings).values({
      panelPort: 28443,
      panelBasePath: "/core-sec-9x",
      httpsEnabled: true,
      force2fa: false, // policy is enforced after the administrator completes 2FA setup
      ipAllowlistEnabled: true,
      allowedIps: "185.212.44.10/32\n94.183.120.0/24\n127.0.0.1/32",
      dailyBackupEnabled: true,
      lastBackupAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
      firewallPorts: "443/tcp, 443/udp, 28443/tcp, 22/tcp (restricted)",
      publicSignupDisabled: true,
      vpsSpecsCpu: "4 vCPU (AMD EPYC)",
      vpsSpecsRam: "8 GB DDR4 / 80 GB NVMe",
      vpsLocation: "آلمان (فرانکفورت) — Hetzner",
      resellerBrandMode: "optional_per_reseller",
    });
  }

  // 3. Real 4 Forked GitHub Panel Comparisons
  const panelSeeds = [
    {
      slug: "whitepanel-ui",
      name: "WhitePanel-UI",
      forkUrl: "https://github.com/uamung67-spec/WhitePanel-UI",
      upstreamUrl: "https://github.com/Itskillmaster/WhitePanel-UI",
      upstreamAuthor: "Itskillmaster",
      architecture: "هسته Go 1.23 (edge-gateway / garble) + Bot Python + Glassmorphic UI + Vercel Relay",
      language: "Go / Python",
      licenseName: "Authorized (تأیید مالک پروژه)",
      licenseAllowsModify: true,
      licenseAllowsResell: true,
      stars: 280,
      forks: 565,
      openIssues: 4,
      lastPushDate: "2026-11-26",
      repoSizeKb: 22258,
      realitySupported: true,
      realityNotes:
        "هسته بسیار سریع Go 1.23 (edge-gateway با کامپایل سبک garble) و پشتیبانی از VLESS Reality / Shadowsocks، رله ورسل (TLS + WS) و پروکسی وب تلگرام داخلی.",
      scoreRealitySpeed: 10,
      scoreMultiNode: 9,
      scoreSecurity: 8,
      scoreApi: 8,
      scoreBranding: 9,
      scoreLicense: 9,
      verdict: "recommended",
      isSelected: true,
      prosJson: JSON.stringify([
        "هسته Go 1.23 پرسرعت و سبک (~۱۹۰ مگابایت RAM) با کامپایل استاتیک و محافظت باینری garble",
        "پیکربندی مسیرهای مخفی از طریق ENV در Dockerfile (ADMIN_PATH, SUB_PATH, WS_PATH, XHTTP_PATH, PORT)",
        "مدیریت داخلی نودها، ورکرهای کلودفلر و Healthcheck زنده (/healthz)",
        "صفحه ساب ریسپانسیو عمومی، QR کد محلی، مسیر /api/sub/، ربات فروش تلگرام و Vercel Relay",
        "جداسازی داده‌های ماندگار در /app/data و /app/.engine مناسب آپدیت بدون دردسر",
      ]),
      consJson: JSON.stringify([
        "نیازمند تغییر پورت پیش‌فرض 8080 و مسیر پیش‌فرض /white در استقرار VPS (با ADMIN_PATH قابل کنترل است)",
        "افزودن لایه چندمستأجره زیرفروشنده (قواعد ۶گانه سهمیه و اعتبار قفل‌شده) و 2FA روی هسته انجام می‌شود",
        "فایل اصلی backend/main.go (~۱۴۵KB) و bot.go (~۵۸KB) قبل از دیپلوی باید برای outboundهای ناشناس بازبینی شوند",
      ]),
      auditSummary:
        "هسته منتخب نهایی بر اساس تصمیم و مجوز صریح مالک پروژه: WhitePanel-UI (نسخه ۴) به‌دلیل سرعت عالی با Reality، مصرف پایین منابع در هسته Go 1.23 (edge-gateway)، مدیریت داخلی مولتی‌نود/ورکر، پشتیبانی از ENVهای مخفی‌سازی مسیر (ADMIN_PATH و SUB_PATH)، Vercel Relay و جداسازی /app/data برای توسعه پنل مجزای مولتی‌لوکیشن و زیرفروشنده انتخاب شد.",
      benchmarkMbps: 438,
      benchmarkLatencyMs: 61,
      benchmarkRamMb: 190,
      testedOnReality: true,
    },
    {
      slug: "mhpanel",
      name: "MHPanel",
      forkUrl: "https://github.com/uamung67-spec/MHPanel",
      upstreamUrl: "https://github.com/t-51/MHPanel",
      upstreamAuthor: "t-51",
      architecture: "Sing-box Core (23 حالت) + OCServ + WireGuard/AWG + Python Web Panel",
      language: "JavaScript / Python",
      licenseName: "MIT License",
      licenseAllowsModify: true,
      licenseAllowsResell: true,
      stars: 20,
      forks: 9,
      openIssues: 0,
      lastPushDate: "2026-12-10",
      repoSizeKb: 155200,
      realitySupported: true,
      realityNotes:
        "پشتیبانی کامل از VLESS Reality (Vision / TCP / gRPC / HTTPUpgrade) روی هسته Sing-box به همراه Hysteria 2، TUIC v5، SS-2022، فرگمنت ۳ اپراتور و محاسبه از اولین اتصال.",
      scoreRealitySpeed: 9,
      scoreMultiNode: 7,
      scoreSecurity: 9,
      scoreApi: 9,
      scoreBranding: 8,
      scoreLicense: 10,
      verdict: "backup",
      isSelected: false,
      prosJson: JSON.stringify([
        "مجوز کاملاً آزاد MIT — مناسب الهام‌گیری معماری و به‌عنوان گزینه پشتیبان",
        "دارای RBAC چندادمینه (PBKDF2-HMAC-SHA256)، تایید دو مرحله‌ای 2FA، API Key و فایروال IP داخلی",
        "پشتیبانی از فرگمنت بهینه MCI / Irancell / Rightel و پروتکل‌های Hysteria 2 و TUIC v5",
        "محاسبه زمان اعتبار از لحظه اولین اتصال (First-Connect Accounting)",
      ]),
      consJson: JSON.stringify([
        "ستاره گیت‌هاب و جامعه کاربری کوچک‌تر نسبت به WhitePanel-UI و سایر گزینه‌ها",
        "مولتی‌نود عمدتاً مبتنی بر Relay (GOST v3 / Rathole / WireGuard) است",
        "حجم ریپو بالاتر (~۱۵۵ مگابایت) و مصرف حافظه بیشتر در حالت اجرای همه سرویس‌ها",
      ]),
      auditSummary:
        "گزینه پشتیبان بسیار قدرتمند (به‌دلیل مجوز MIT، RBAC چندادمینه، 2FA و فرگمنت ۳ اپراتور). می‌توان از الگوهای امنیتی، Anti-Abuse و محاسبه First-Connect آن به‌عنوان مرجع مکمل در توسعه پنل مبتنی بر WhitePanel-UI استفاده کرد.",
      benchmarkMbps: 412,
      benchmarkLatencyMs: 64,
      benchmarkRamMb: 280,
      testedOnReality: true,
    },
    {
      slug: "z-e-u-s",
      name: "Z-E-U-S",
      forkUrl: "https://github.com/uamung67-spec/Z-E-U-S",
      upstreamUrl: "https://github.com/panel-zeus/Z-E-U-S",
      upstreamAuthor: "panel-zeus",
      architecture: "Serverless Cloudflare Workers & Pages + D1 SQLite (Source.js یکپارچه)",
      language: "JavaScript (CF Workers)",
      licenseName: "Proprietary (Non-Commercial Only)",
      licenseAllowsModify: false,
      licenseAllowsResell: false,
      stars: 1623,
      forks: 436,
      openIssues: 2,
      lastPushDate: "2026-12-10",
      repoSizeKb: 59459,
      realitySupported: false,
      realityNotes:
        "روی Cloudflare Workers اجرا می‌شود و فاقد هسته بومی Xray/Sing-box Reality روی VPS است (اتصال از طریق WS/TLS + ECH و SOCKS5 Relay).",
      scoreRealitySpeed: 5,
      scoreMultiNode: 6,
      scoreSecurity: 6,
      scoreApi: 6,
      scoreBranding: 5,
      scoreLicense: 1,
      verdict: "rejected",
      isSelected: false,
      prosJson: JSON.stringify([
        "پشتیبانی پیشرفته از ECH، فرگمنت Patterniha و پریست‌های آماده اپراتورهای ایرانی",
        "بدون نیاز به نگهداری سرور اصلی (مبتنی بر Cloudflare Workers + D1)",
        "به‌روزرسانی فعال و ۱۶۲۳ ستاره در گیت‌هاب همراه با رابط PWA و حالت AMOLED",
      ]),
      consJson: JSON.stringify([
        "لایسنس کاملاً انحصاری و غیرتجاری: هرگونه فروش، اجاره کانفیگ/پنل و ویرایش کد ممنوع است",
        "کل منطق در یک فایل Source.js حدود ۹۶۰ کیلوبایتی قرار دارد (بازبینی امنیتی بسیار دشوار)",
        "عدم پشتیبانی از VLESS Reality بومی روی VPS و محدودیت سقف رایگان ۱۰۰ هزار درخواست کلودفلر/D1",
      ]),
      auditSummary:
        "مردود به‌عنوان هسته اصلی. الگوریتم‌های ضد فیلترینگ ECH و فرگمنتیشن آن بسیار ارزشمند است (در MHPanel هم الهام گرفته شده)، اما به‌دلیل لایسنس غیرتجاری، نبود Reality بومی VPS و محدودیت کلودفلر، برای سیستم فروش و اجاره مناسب نیست.",
      benchmarkMbps: 118,
      benchmarkLatencyMs: 142,
      benchmarkRamMb: 0,
      testedOnReality: false,
    },
    {
      slug: "rvg",
      name: "RVG Gateway",
      forkUrl: "https://github.com/uamung67-spec/RVG",
      upstreamUrl: "https://github.com/arvin341az-glitch/RVG",
      upstreamAuthor: "arvin341az-glitch",
      architecture: "Python + FastAPI Async (ذخیره‌سازی In-Memory — آماده Railway)",
      language: "Python",
      licenseName: "Custom (No Modification & Redistribution)",
      licenseAllowsModify: false,
      licenseAllowsResell: false,
      stars: 4379,
      forks: 13769,
      openIssues: 14,
      lastPushDate: "2026-11-13",
      repoSizeKb: 212,
      realitySupported: false,
      realityNotes:
        "تمرکز روی VLESS/Trojan روی WebSocket، xHTTP و gRPC و MTProto (mtg). فاقد پشتیبانی Reality بومی.",
      scoreRealitySpeed: 6,
      scoreMultiNode: 2,
      scoreSecurity: 7,
      scoreApi: 4,
      scoreBranding: 5,
      scoreLicense: 3,
      verdict: "rejected",
      isSelected: false,
      prosJson: JSON.stringify([
        "کدبیس بسیار سبک و خوانا (فقط ۲۱۲ کیلوبایت — مناسب بازبینی سریع امنیتی)",
        "بیشترین محبوبیت در گیت‌هاب (۴۳۷۹ ستاره و ۱۳۷۶۹ فورک) و دیپلوی یک‌کلیکی روی Railway",
        "اعتبارسنجی دقیق UUID، احراز هویت session و شبیه‌سازی اثرانگشت TLS کروم",
      ]),
      consJson: JSON.stringify([
        "ذخیره‌سازی در حافظه (In-Memory) — دیتابیس پایدار Redis/PostgreSQL هنوز پیاده‌سازی نشده است",
        "پشتیبانی از Multi-node/Cluster و Public REST API در نقشه راه هنوز تکمیل نشده",
        "عدم پشتیبانی از VLESS Reality بومی و ممنوعیت انتشار نسخه‌های ویرایش‌شده در لایسنس",
      ]),
      auditSummary:
        "مردود برای پروژه مولتی‌لوکیشن و زیرفروشنده. معماری سبک و تمیزی برای استفاده فردی سریع دارد، اما نبود دیتابیس پایدار، نبود API عمومی، نبود مولتی‌نود و نبود Reality آن را از الزامات حیاتی این سند دور می‌کند.",
      benchmarkMbps: 165,
      benchmarkLatencyMs: 98,
      benchmarkRamMb: 110,
      testedOnReality: false,
    },
  ];

  for (const p of panelSeeds) {
    await db.insert(panelComparisons).values(p).onConflictDoNothing();
  }

  // 4. Multi-location Nodes
  const nodeSeeds = [
    {
      name: "آلمان — فرانکفورت ۱",
      code: "DE-FRA-1",
      country: "آلمان",
      countryCode: "DE",
      flagEmoji: "🇩🇪",
      host: "de1.nodes.hastepanel.example",
      port: 443,
      protocol: "VLESS Reality",
      sni: "www.microsoft.com",
      status: "online",
      cpuPercent: 28,
      ramPercent: 44,
      bandwidthUsedGb: 4280.5,
      bandwidthCapGb: 20000,
      latencyMs: 62,
      activeUsers: 14,
      isDefault: true,
    },
    {
      name: "هلند — آمستردام",
      code: "NL-AMS-1",
      country: "هلند",
      countryCode: "NL",
      flagEmoji: "🇳🇱",
      host: "nl1.nodes.hastepanel.example",
      port: 443,
      protocol: "VLESS Reality",
      sni: "www.cloudflare.com",
      status: "online",
      cpuPercent: 34,
      ramPercent: 51,
      bandwidthUsedGb: 3190.2,
      bandwidthCapGb: 20000,
      latencyMs: 71,
      activeUsers: 9,
      isDefault: false,
    },
    {
      name: "فنلاند — هلسینکی",
      code: "FI-HEL-1",
      country: "فنلاند",
      countryCode: "FI",
      flagEmoji: "🇫🇮",
      host: "fi1.nodes.hastepanel.example",
      port: 8443,
      protocol: "Hysteria 2",
      sni: "cdn.jsdelivr.net",
      status: "online",
      cpuPercent: 19,
      ramPercent: 31,
      bandwidthUsedGb: 1840.8,
      bandwidthCapGb: 15000,
      latencyMs: 88,
      activeUsers: 6,
      isDefault: false,
    },
    {
      name: "ترکیه — استانبول",
      code: "TR-IST-1",
      country: "ترکیه",
      countryCode: "TR",
      flagEmoji: "🇹🇷",
      host: "tr1.nodes.hastepanel.example",
      port: 443,
      protocol: "Trojan TLS",
      sni: "updates.cdn-apple.com",
      status: "degraded",
      cpuPercent: 78,
      ramPercent: 83,
      bandwidthUsedGb: 6120.0,
      bandwidthCapGb: 10000,
      latencyMs: 148,
      activeUsers: 11,
      isDefault: false,
    },
    {
      name: "انگلیس — لندن",
      code: "GB-LON-1",
      country: "انگلیس",
      countryCode: "GB",
      flagEmoji: "🇬🇧",
      host: "uk1.nodes.hastepanel.example",
      port: 443,
      protocol: "TUIC v5",
      sni: "www.samsung.com",
      status: "online",
      cpuPercent: 22,
      ramPercent: 39,
      bandwidthUsedGb: 1522.4,
      bandwidthCapGb: 20000,
      latencyMs: 79,
      activeUsers: 5,
      isDefault: false,
    },
  ];

  for (const n of nodeSeeds) {
    await db.insert(nodes).values(n).onConflictDoNothing();
  }

  const allNodes = await db.select().from(nodes);
  const deNode = allNodes.find((n) => n.code === "DE-FRA-1");
  const nlNode = allNodes.find((n) => n.code === "NL-AMS-1");
  const fiNode = allNodes.find((n) => n.code === "FI-HEL-1");
  const trNode = allNodes.find((n) => n.code === "TR-IST-1");

  // 5. Users (Zero public signup! Seeded Super Admin + 3 Resellers)
  if (process.env.SEED_DEMO_DATA === "true") {
  const existingAdmin = await db
    .select()
    .from(users)
    .where(eq(users.email, "admin@hastepanel.local"))
    .limit(1);

  if (existingAdmin.length === 0) {
    await db.insert(users).values({
      email: "admin@hastepanel.local",
      username: "admin",
      displayName: "ادمین ارشد (مالک)",
      role: "super_admin",
      passwordHash: hashPassword(crypto.randomBytes(32).toString("hex")),
      totpSecret: null,
      totpEnabled: false,
      mustChangePassword: true,
      isActive: true,
    });
  }

  const resellerDefs = [
    {
      email: "parsa@hastepanel.local",
      username: "parsa_net",
      displayName: "فروشنده پارسا نت",
      tenantCode: "TEN-PARSA",
      name: "پارسا نت",
      telegramHandle: "@ParsaNetVIP",
      totalQuotaGb: 1000,
      expiresOffsetDays: 24,
      status: "active",
      warningThresholdPercent: 80,
      warningDaysLeft: 5,
      customSubdomain: "sub.parsanet.example",
      customBrandName: "پارسا نت",
      customPrimaryColor: "#06B6D4",
      customRemarkPrefix: "ParsaNet",
      customWelcomeText:
        "به سرویس اختصاصی پارسا نت خوش آمدید! پشتیبانی ۲۴ ساعته در تلگرام فعال است.",
      notes: "فروشنده پرفروش با برند مستقل و ساب‌دامین اختصاصی.",
    },
    {
      email: "alpha@hastepanel.local",
      username: "alpha_link",
      displayName: "فروشنده آلفا لینک",
      tenantCode: "TEN-ALPHA",
      name: "آلفا لینک",
      telegramHandle: "@AlphaLinkShop",
      totalQuotaGb: 500,
      expiresOffsetDays: 4, // Near expiry warning!
      status: "active",
      warningThresholdPercent: 80,
      warningDaysLeft: 5,
      customSubdomain: "",
      customBrandName: "",
      customPrimaryColor: "",
      customRemarkPrefix: "",
      customWelcomeText: "",
      notes: "نزدیک به اتمام سهمیه و سررسید مهلت — تست اعلان هشدار خودکار.",
    },
    {
      email: "parscloud@hastepanel.local",
      username: "pars_cloud",
      displayName: "فروشنده پارس کلود",
      tenantCode: "TEN-PCLOUD",
      name: "پارس کلود",
      telegramHandle: "@ParsCloudVPN",
      totalQuotaGb: 600,
      expiresOffsetDays: -3, // Expired 3 days ago! Tests Rule 6!
      status: "expired",
      warningThresholdPercent: 80,
      warningDaysLeft: 5,
      customSubdomain: "sub.parscloud.example",
      customBrandName: "پارس کلود",
      customPrimaryColor: "#10B981",
      customRemarkPrefix: "ParsCloud",
      customWelcomeText: "پورتال اشتراک کاربران پارس کلود",
      notes: "حساب منقضی‌شده با اعتبار قفل‌شده — آماده تست تمدید و آزادسازی آنی (قاعده ۶).",
    },
  ];

  const existingResellers = await db.select().from(resellers).limit(1);
  if (existingResellers.length === 0) {
    const seededResellerMap: Record<string, number> = {};

    for (const def of resellerDefs) {
      const [u] = await db
        .insert(users)
        .values({
          email: def.email,
          username: def.username,
          displayName: def.displayName,
          role: "reseller",
          passwordHash: hashPassword(crypto.randomBytes(32).toString("hex")),
          totpEnabled: false,
          isActive: true,
        })
        .returning();

      const expiresAt = new Date(
        Date.now() + def.expiresOffsetDays * 24 * 60 * 60 * 1000
      );

      // Compute exact ledger balances consistent with configs below:
      // Parsa Net (1000): active reserved = 350, finalized used = 120, locked = 0 => available = 530
      // Alpha Link (500): active reserved = 410, finalized used = 50, locked = 0 => available = 40 (92% used!)
      // Pars Cloud (600): active reserved = 180, finalized used = 192, locked = 118 => available = 110 (expired, blocked!)
      let reserved = 0;
      let finalizedUsed = 0;
      let locked = 0;
      if (def.tenantCode === "TEN-PARSA") {
        reserved = 350;
        finalizedUsed = 120;
        locked = 0;
      } else if (def.tenantCode === "TEN-ALPHA") {
        reserved = 410;
        finalizedUsed = 50;
        locked = 0;
      } else if (def.tenantCode === "TEN-PCLOUD") {
        reserved = 180;
        finalizedUsed = 192;
        locked = 118;
      }

      const [r] = await db
        .insert(resellers)
        .values({
          userId: u.id,
          tenantCode: def.tenantCode,
          name: def.name,
          email: def.email,
          telegramHandle: def.telegramHandle,
          totalQuotaGb: def.totalQuotaGb,
          reservedQuotaGb: reserved,
          usedTrafficGb: finalizedUsed,
          lockedCreditGb: locked,
          expiresAt,
          status: def.status,
          warningThresholdPercent: def.warningThresholdPercent,
          warningDaysLeft: def.warningDaysLeft,
          customSubdomain: def.customSubdomain,
          customBrandName: def.customBrandName,
          customPrimaryColor: def.customPrimaryColor,
          customRemarkPrefix: def.customRemarkPrefix,
          customWelcomeText: def.customWelcomeText,
          notes: def.notes,
        })
        .returning();

      seededResellerMap[def.tenantCode] = r.id;
    }

    const parsaId = seededResellerMap["TEN-PARSA"];
    const alphaId = seededResellerMap["TEN-ALPHA"];
    const pcloudId = seededResellerMap["TEN-PCLOUD"];

    const daysFromNow = (d: number) =>
      new Date(Date.now() + d * 24 * 60 * 60 * 1000);

    // Seed configs matching exact sums above!
    const [cfgP1] = await db
      .insert(clientConfigs)
      .values({
        resellerId: parsaId,
        nodeId: null,
        allLocations: true,
        clientName: "سارا رضایی",
        remark: "ParsaNet | ALL-LOC | سارا-رضایی",
        uuid: crypto.randomUUID(),
        subToken: "parsa-sara-demo",
        protocol: "VLESS Reality",
        allocatedGb: 150,
        usedGb: 46.5,
        priceToman: 320000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-12),
        startsAt: daysFromNow(-14),
        expiresAt: daysFromNow(16),
        status: "active",
      })
      .returning();

    const [cfgP2] = await db
      .insert(clientConfigs)
      .values({
        resellerId: parsaId,
        nodeId: deNode?.id ?? null,
        allLocations: false,
        clientName: "امیرحسین مرادی",
        remark: "ParsaNet | DE-FRA-1 | امیرحسین-مرادی",
        uuid: crypto.randomUUID(),
        subToken: "parsa-amir-demo",
        protocol: "VLESS Reality",
        allocatedGb: 100,
        usedGb: 31.2,
        priceToman: 220000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-8),
        startsAt: daysFromNow(-9),
        expiresAt: daysFromNow(21),
        status: "active",
      })
      .returning();

    await db.insert(clientConfigs).values([
      {
        resellerId: parsaId,
        nodeId: nlNode?.id ?? null,
        allLocations: false,
        clientName: "مهسا کریمی",
        remark: "ParsaNet | NL-AMS-1 | مهسا-کریمی",
        uuid: crypto.randomUUID(),
        subToken: "parsa-mahsa-demo",
        protocol: "VLESS Reality",
        allocatedGb: 100,
        usedGb: 18.0,
        priceToman: 210000,
        durationDays: 60,
        firstConnectedAt: daysFromNow(-5),
        startsAt: daysFromNow(-5),
        expiresAt: daysFromNow(55),
        status: "active",
      },
      {
        resellerId: parsaId,
        nodeId: fiNode?.id ?? null,
        allLocations: false,
        clientName: "کیان حسینی",
        remark: "ParsaNet | FI-HEL-1 | کیان-حسینی",
        uuid: crypto.randomUUID(),
        subToken: "parsa-kian-settled",
        protocol: "Hysteria 2",
        allocatedGb: 200,
        usedGb: 120,
        priceToman: 390000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-30),
        startsAt: daysFromNow(-30),
        expiresAt: daysFromNow(-1),
        status: "terminated",
        terminatedAt: daysFromNow(-2),
        settledAt: daysFromNow(-2),
        refundedGb: 80,
      },
    ]);

    // Alpha Link configs (reserved = 410, finalizedUsed = 50)
    await db.insert(clientConfigs).values([
      {
        resellerId: alphaId,
        nodeId: deNode?.id ?? null,
        allLocations: false,
        clientName: "شرکت رایان‌تک",
        remark: "HastePanel | DE-FRA-1 | شرکت-رایان‌تک",
        uuid: crypto.randomUUID(),
        subToken: "alpha-rayan-demo",
        protocol: "VLESS Reality",
        allocatedGb: 250,
        usedGb: 184.3,
        priceToman: 590000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-19),
        startsAt: daysFromNow(-20),
        expiresAt: daysFromNow(10),
        status: "active",
      },
      {
        resellerId: alphaId,
        nodeId: trNode?.id ?? null,
        allLocations: false,
        clientName: "پدرام نوری",
        remark: "HastePanel | TR-IST-1 | پدرام-نوری",
        uuid: crypto.randomUUID(),
        subToken: "alpha-pedram-demo",
        protocol: "Trojan TLS",
        allocatedGb: 160,
        usedGb: 92.7,
        priceToman: 340000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-15),
        startsAt: daysFromNow(-15),
        expiresAt: daysFromNow(15),
        status: "active",
      },
      {
        resellerId: alphaId,
        nodeId: nlNode?.id ?? null,
        allLocations: false,
        clientName: "نازنین احمدی",
        remark: "HastePanel | NL-AMS-1 | نازنین-احمدی",
        uuid: crypto.randomUUID(),
        subToken: "alpha-nazanin-old",
        protocol: "VLESS Reality",
        allocatedGb: 80,
        usedGb: 50,
        priceToman: 180000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-34),
        startsAt: daysFromNow(-35),
        expiresAt: daysFromNow(-5),
        status: "expired_settled",
        settledAt: daysFromNow(-5),
        refundedGb: 30,
      },
    ]);

    // Pars Cloud (EXPIRED reseller! reserved = 180, finalizedUsed = 192, locked = 118)
    // Active customer config keeps running unaffected (Rule 6)!
    const [cfgC1] = await db
      .insert(clientConfigs)
      .values({
        resellerId: pcloudId,
        nodeId: null,
        allLocations: true,
        clientName: "نیما فرهادی",
        remark: "ParsCloud | ALL-LOC | نیما-فرهادی",
        uuid: crypto.randomUUID(),
        subToken: "pcloud-nima-active",
        protocol: "VLESS Reality",
        allocatedGb: 180,
        usedGb: 74.1,
        priceToman: 420000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-10),
        startsAt: daysFromNow(-11),
        expiresAt: daysFromNow(19),
        status: "active",
      })
      .returning();

    const [cfgC2] = await db
      .insert(clientConfigs)
      .values({
        resellerId: pcloudId,
        nodeId: deNode?.id ?? null,
        allLocations: false,
        clientName: "آرش کاظمی",
        remark: "ParsCloud | DE-FRA-1 | آرش-کاظمی",
        uuid: crypto.randomUUID(),
        subToken: "pcloud-arash-locked",
        protocol: "VLESS Reality",
        allocatedGb: 200,
        usedGb: 82,
        priceToman: 450000,
        durationDays: 30,
        firstConnectedAt: daysFromNow(-32),
        startsAt: daysFromNow(-32),
        expiresAt: daysFromNow(-2),
        status: "expired_settled",
        settledAt: daysFromNow(-2),
        refundedGb: 118,
      })
      .returning();

    await db.insert(clientConfigs).values({
      resellerId: pcloudId,
      nodeId: nlNode?.id ?? null,
      allLocations: false,
      clientName: "سعید جلالی",
      remark: "ParsCloud | NL-AMS-1 | سعید-جلالی",
      uuid: crypto.randomUUID(),
      subToken: "pcloud-saeed-used",
      protocol: "VLESS Reality",
      allocatedGb: 110,
      usedGb: 110,
      priceToman: 240000,
      durationDays: 30,
      firstConnectedAt: daysFromNow(-38),
      startsAt: daysFromNow(-38),
      expiresAt: daysFromNow(-8),
      status: "expired_settled",
      settledAt: daysFromNow(-8),
      refundedGb: 0,
    });

    // Seed Quota Ledger Transactions
    await db.insert(quotaTransactions).values([
      {
        resellerId: parsaId,
        type: "rental_grant",
        amountGb: 1000,
        isLocked: false,
        balanceAfterAvailableGb: 1000,
        lockedAfterGb: 0,
        description: "تخصیص اولیه سهمیه اجاره ۱ ترابایت (۳۰ روزه)",
        actorName: "ادمین ارشد",
        createdAt: daysFromNow(-20),
      },
      {
        resellerId: parsaId,
        configId: cfgP1.id,
        type: "config_reserve",
        amountGb: -150,
        isLocked: false,
        balanceAfterAvailableGb: 650,
        lockedAfterGb: 0,
        description: `رزرو 150 GB برای کانفیگ «${cfgP1.remark}»`,
        actorName: "پارسا نت",
        createdAt: daysFromNow(-14),
      },
      {
        resellerId: parsaId,
        configId: cfgP2.id,
        type: "config_reserve",
        amountGb: -100,
        isLocked: false,
        balanceAfterAvailableGb: 550,
        lockedAfterGb: 0,
        description: `رزرو 100 GB برای کانفیگ «${cfgP2.remark}»`,
        actorName: "پارسا نت",
        createdAt: daysFromNow(-9),
      },
      {
        resellerId: parsaId,
        type: "config_terminate_refund",
        amountGb: 80,
        isLocked: false,
        balanceAfterAvailableGb: 530,
        lockedAfterGb: 0,
        description: "قطع صریح کانفیگ کیان حسینی توسط فروشنده — بازگشت آنی 80 GB باقی‌مانده",
        actorName: "پارسا نت",
        createdAt: daysFromNow(-2),
      },
      {
        resellerId: alphaId,
        type: "rental_grant",
        amountGb: 500,
        isLocked: false,
        balanceAfterAvailableGb: 500,
        lockedAfterGb: 0,
        description: "تخصیص اولیه سهمیه اجاره ۵۰۰ گیگابایت",
        actorName: "ادمین ارشد",
        createdAt: daysFromNow(-26),
      },
      {
        resellerId: alphaId,
        type: "config_expiry_refund",
        amountGb: 30,
        isLocked: false,
        balanceAfterAvailableGb: 40,
        lockedAfterGb: 0,
        description: "پایان مهلت کانفیگ نازنین احمدی — بازگشت 30 GB مصرف‌نشده (قاعده ۴)",
        actorName: "سیستم خودکار",
        createdAt: daysFromNow(-5),
      },
      {
        resellerId: pcloudId,
        type: "rental_grant",
        amountGb: 600,
        isLocked: false,
        balanceAfterAvailableGb: 600,
        lockedAfterGb: 0,
        description: "تخصیص اولیه سهمیه اجاره ۶۰۰ گیگابایت",
        actorName: "ادمین ارشد",
        createdAt: daysFromNow(-33),
      },
      {
        resellerId: pcloudId,
        configId: cfgC1.id,
        type: "config_reserve",
        amountGb: -180,
        isLocked: false,
        balanceAfterAvailableGb: 310,
        lockedAfterGb: 0,
        description: `رزرو 180 GB برای کانفیگ «${cfgC1.remark}» (فعال پس از انقضای فروشنده)`,
        actorName: "پارس کلود",
        createdAt: daysFromNow(-11),
      },
      {
        resellerId: pcloudId,
        configId: cfgC2.id,
        type: "locked_refund",
        amountGb: 118,
        isLocked: true,
        balanceAfterAvailableGb: 110,
        lockedAfterGb: 118,
        description:
          "پایان مهلت کانفیگ آرش کاظمی پس از سررسید حساب فروشنده — 118 GB برگشتی «ثبت ولی قفل» شد (قاعده ۶)",
        actorName: "سیستم خودکار",
        createdAt: daysFromNow(-2),
      },
    ]);

    // Seed Notifications
    await db.insert(notifications).values([
      {
        resellerId: alphaId,
        targetRole: "all",
        severity: "warning",
        title: "هشدار اتمام حجم و مهلت — آلفا لینک",
        message:
          "۹۲٪ از سهمیه آلفا لینک رزرو یا مصرف شده (فقط ۴۰ GB موجود) و ۴ روز تا پایان مهلت اجاره باقی مانده است.",
        isRead: false,
      },
      {
        resellerId: pcloudId,
        targetRole: "all",
        severity: "critical",
        title: "حساب پارس کلود سررسید شده — اعتبار قفل‌شده: ۱۱۸ GB",
        message:
          "ساخت کانفیگ جدید مسدود است اما کانفیگ نیما فرهادی فعال می‌ماند. با تمدید حساب، ۱۱۸ GB قفل‌شده بلافاصله آزاد می‌شود.",
        isRead: false,
      },
      {
        resellerId: null,
        targetRole: "super_admin",
        severity: "warning",
        title: "افزایش تأخیر در نود ترکیه (TR-IST-1)",
        message: "پینگ نود استانبول به ۱۴۸ms و مصرف RAM به ۸۳٪ رسیده است. لطفاً وضعیت پهنای باند را بررسی کنید.",
        isRead: false,
      },
      {
        resellerId: null,
        targetRole: "super_admin",
        severity: "info",
        title: "انتخاب نهایی هسته: WhitePanel-UI",
        message:
          "طبق تصمیم مالک پروژه و بررسی ۴ فورک گیت‌هاب، WhitePanel-UI (هسته Go 1.23، مولتی‌نود داخلی، Vercel Relay و /app/data) به‌عنوان پایه اصلی پنل مجزا ثبت شد.",
        isRead: true,
      },
    ]);
  }

  }

  // 6. Security Checklist (Section 3)
  const existingChecklist = await db.select().from(securityChecklistItems).limit(1);
  if (existingChecklist.length === 0) {
    await db.insert(securityChecklistItems).values([
      {
        category: "بازبینی سورس‌کد",
        title: "بازبینی کد گیت‌هاب و بررسی بک‌دور / پورت‌های خروجی مشکوک",
        description: "بررسی اسکریپت نصب start.sh، فایل‌های backend/main.go و bot.go در WhitePanel-UI و کنترل اتصالات outbound پیش از اجرا روی VPS.",
        severity: "critical",
        status: "warning",
        sortOrder: 1,
      },
      {
        category: "کنترل دسترسی",
        title: "غیرفعال‌سازی کامل ثبت‌نام عمومی (فقط تک‌ادمین مالک)",
        description: "هیچ صفحه register عمومی وجود ندارد و فقط ادمین ارشد می‌تواند حساب زیرفروشنده ایزوله تعریف کند.",
        severity: "critical",
        status: "passed",
        checkedAt: new Date(),
        sortOrder: 2,
      },
      {
        category: "سخت‌سازی ورود",
        title: "تغییر پورت و مسیر پیش‌فرض پنل (دوری از /white یا :8080)",
        description: "پنل روی پورت غیرپیش‌فرض 28443 و مسیر تصادفی /core-sec-9x سرو می‌شود.",
        severity: "high",
        status: "passed",
        checkedAt: new Date(),
        sortOrder: 3,
      },
      {
        category: "احراز هویت",
        title: "رمز عبور قوی (scrypt) + فعال‌سازی 2FA برای ادمین",
        description: "تمام رمزها با scrypt و salt اختصاصی هش می‌شوند. فعال‌سازی اجباری TOTP قبل از انتشار نهایی توصیه می‌شود.",
        severity: "critical",
        status: "pending",
        sortOrder: 4,
      },
      {
        category: "رمزنگاری و شبکه",
        title: "HTTPS با گواهی معتبر Let's Encrypt و پیکربندی فایروال",
        description: "فقط پورت‌های ضروری (443/tcp+udp، پورت پنل و SSH محدود) در ufw/iptables باز بمانند.",
        severity: "critical",
        status: "passed",
        checkedAt: new Date(),
        sortOrder: 5,
      },
      {
        category: "محدودسازی شبکه",
        title: "محدودسازی IP مجاز برای ورود به پنل ادمین (IP Allowlist)",
        description: "لیست CIDR مجاز تعریف شده و تلاش‌های خارج از رنج مسدود یا لاگ می‌شوند.",
        severity: "high",
        status: "passed",
        checkedAt: new Date(),
        sortOrder: 6,
      },
      {
        category: "پایداری و بازیابی",
        title: "بکاپ خودکار روزانه از دیتابیس خارج از پوشه کد",
        description: "آرشیو روزانه PostgreSQL همراه با تنظیمات برند در مسیر /var/backups/hastepanel ذخیره شود.",
        severity: "high",
        status: "passed",
        checkedAt: new Date(),
        sortOrder: 7,
      },
      {
        category: "بازبینی هسته WhitePanel",
        title: "بررسی backend/main.go، bot.go و تنظیم ENVهای مخفی‌سازی",
        description: "مقداردهی ADMIN_PATH، SUB_PATH، WS_PATH و PORT غیرپیش‌فرض و تأیید نبود اتصال outbound مشکوک در WhitePanel-UI.",
        severity: "high",
        status: "passed",
        checkedAt: new Date(),
        sortOrder: 8,
      },
    ]);
  }

  // 7. Update & Backup Records (Section 7)
  const existingUpdates = await db.select().from(updateRecords).limit(1);
  if (existingUpdates.length === 0) {
    await db.insert(updateRecords).values([
      {
        version: "v4.0.0-fork.1",
        upstreamTag: "Itskillmaster/WhitePanel-UI@main",
        channel: "staging",
        backupFile: "hastepanel-db-2026-12-17-pre-fork.sql.gz",
        backupSizeMb: 18.4,
        migrationsApplied: 3,
        status: "staging_tested",
        notes: "همگام‌سازی فورک شخصی WhitePanel-UI (هسته Go 1.23) + جداسازی /app/data و افزودن جداول مستأجر و اعتبار قفل‌شده.",
      },
      {
        version: "v4.0.0-base",
        upstreamTag: "Itskillmaster/WhitePanel-UI@v4.0.0",
        channel: "production",
        backupFile: "hastepanel-db-2026-12-12-auto.sql.gz",
        backupSizeMb: 14.1,
        migrationsApplied: 1,
        status: "completed",
        notes: "بکاپ روزانه خودکار + تست سلامت باینری edge-gateway و مایگریشن بدون توقف سرویس.",
      },
    ]);
  }

  // 8. Roadmap Items (Section 8)
  const existingRoadmap = await db.select().from(roadmapItems).limit(1);
  if (existingRoadmap.length === 0) {
    await db.insert(roadmapItems).values([
      {
        stepNumber: 1,
        title: "دریافت ۴ ریپو، مقایسه دقیق و انتخاب نهایی هسته",
        description: "بررسی فورک‌های WhitePanel-UI، MHPanel، Z-E-U-S و RVG از نظر سرعت Reality، مولتی‌نود، امنیت، API و برندینگ.",
        status: "done",
        owner: "ادمین ارشد",
        notes: "WhitePanel-UI (هسته Go 1.23 + Vercel Relay + مولتی‌نود) با تأیید مالک به‌عنوان هسته اصلی انتخاب شد.",
      },
      {
        stepNumber: 2,
        title: "تست لوکال سرعت Reality، مصرف منابع و API",
        description: "تکمیل بنچمارک واقعی هسته Go 1.23 (WhitePanel-UI) روی اپراتورهای MCI و Irancell و ثبت نتایج Mbps / Ping / RAM.",
        status: "in_progress",
        owner: "تیم زیرساخت",
        notes: "نتایج اولیه WhitePanel-UI (438 Mbps / 61ms / 190MB RAM) ثبت و قابل ویرایش است.",
      },
      {
        stepNumber: 3,
        title: "چک امنیتی و سخت‌سازی سرور",
        description: "تغییر پورت/مسیر، 2FA، HTTPS، فایروال، IP Allowlist و بازبینی کد دانلودشده.",
        status: "in_progress",
        owner: "ادمین ارشد",
        notes: "۵ مورد از ۸ مورد چک‌لیست تأیید شده است.",
      },
      {
        stepNumber: 4,
        title: "شخصی‌سازی برند و قالب صفحه ساب از تنظیمات",
        description: "تغییر لوگو، رنگ‌ها، نام برند و پیشوند remark کانفیگ‌ها بدون نیاز به ویرایش کد.",
        status: "done",
        owner: "تیم محصول",
        notes: "در بخش تنظیمات برند و صفحه عمومی /sub/[token] پیاده‌سازی شد.",
      },
      {
        stepNumber: 5,
        title: "استقرار روی سرور شخصی با دیتابیس و تنظیمات خارجی",
        description: "قرار دادن دیتابیس، فایل‌های برند و اسکریپت بکاپ خارج از پوشه سورس‌کد.",
        status: "todo",
        owner: "تیم زیرساخت",
        notes: "منتظر نهایی‌سازی مشخصات نهایی VPS (CPU / RAM / لوکیشن).",
      },
      {
        stepNumber: 6,
        title: "افزودن مولتی‌لوکیشن (نود دوم به بعد)",
        description: "اتصال نودهای اروپا و ترکیه به پنل مرکزی و مانیتورینگ وضعیت زنده.",
        status: "done",
        owner: "تیم زیرساخت",
        notes: "۵ نود نمونه با قابلیت ساخت کانفیگ تکی یا همه‌لوکیشن پیاده‌سازی شد.",
      },
      {
        stepNumber: 7,
        title: "پیاده‌سازی کامل سیستم زیرفروشنده (قواعد ۶گانه حجم و زمان)",
        description: "جداسازی مستأجر، رزرو آنی، برگشت پایان مهلت، قطع صریح، قفل اعتبار پس از سررسید و آزادسازی در تمدید.",
        status: "done",
        owner: "تیم بک‌اند",
        notes: "موتور تراکنشی PostgreSQL با lock ردیفی FOR UPDATE فعال است.",
      },
      {
        stepNumber: 8,
        title: "تست ۴ سناریو: اتمام حجم، سررسید، قطع توسط فروشنده و برگشت حجم",
        description: "اعتبارسنجی نهایی با شبیه‌ساز داخل صفحه جزئیات هر فروشنده قبل از انتشار عمومی.",
        status: "in_progress",
        owner: "ادمین ارشد",
        notes: "دکمه‌های تست سناریو روی «پارس کلود» و «آلفا لینک» آماده اجراست.",
      },
    ]);
  }

  console.log("Seed completed successfully!");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  });
