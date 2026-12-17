import { NextResponse } from "next/server";
import { z } from "zod";

export const telegramContactSchema = z
  .string()
  .trim()
  .max(80)
  .refine(
    (value) =>
      value === "" ||
      /^@[A-Za-z0-9_]{5,32}$/.test(value) ||
      /^[1-9]\d{4,14}$/.test(value),
    { message: "آیدی تلگرام باید @username یا شناسهٔ عددی معتبر باشد." }
  );

export const passwordSchema = z
  .string()
  .min(12, "رمز عبور باید حداقل ۱۲ کاراکتر باشد.")
  .max(128, "رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.")
  .regex(/[A-Za-z]/, "رمز عبور باید شامل حرف انگلیسی باشد.")
  .regex(/[0-9]/, "رمز عبور باید شامل عدد باشد.");

export const safeUrlSchema = z
  .string()
  .trim()
  .max(400)
  .refine((value) => {
    if (value === "") return true;
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, { message: "لوگو باید آدرس HTTPS معتبر یا تصویر data باشد." });

export const hostnameSchema = z
  .string()
  .trim()
  .max(120)
  .refine((value) => {
    if (value === "") return true;
    return /^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(value);
  }, { message: "ساب‌دامین معتبر نیست." });

export function getRequestIp(req: Request): string {
  const trustProxy = process.env.TRUST_PROXY === "true";
  const forwarded = req.headers.get("x-forwarded-for");
  const candidate = trustProxy
    ? forwarded?.split(",")[0]?.trim()
    : req.headers.get("x-real-ip")?.trim();
  return candidate || "127.0.0.1";
}

export function isCrossSiteMutation(req: Request): boolean {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false; // CLI/server callers; protected by bearer-less session + SameSite
  try {
    const originHost = new URL(origin).host;
    const host =
      req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      req.headers.get("host") ||
      new URL(req.url).host;
    return originHost !== host;
  } catch {
    return true;
  }
}

export function mutationGuard(req: Request): NextResponse | null {
  if (isCrossSiteMutation(req)) {
    return NextResponse.json(
      { error: "درخواست Cross-Site مجاز نیست." },
      { status: 403 }
    );
  }
  return null;
}

interface RateBucket { count: number; resetAt: number; blockedUntil: number }
const globalRate = globalThis as typeof globalThis & {
  __sonicRateLimit?: Map<string, RateBucket>;
};
const buckets = globalRate.__sonicRateLimit ?? new Map<string, RateBucket>();
globalRate.__sonicRateLimit = buckets;

export function rateLimit(key: string, limit = 10, windowMs = 60_000): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  if (buckets.size > 10_000) {
    for (const [k, value] of buckets) {
      if (value.resetAt < now) buckets.delete(k);
    }
  }
  const bucket = buckets.get(key) ?? { count: 0, resetAt: now + windowMs, blockedUntil: 0 };
  if (bucket.blockedUntil > now) {
    return { allowed: false, retryAfterSeconds: Math.ceil((bucket.blockedUntil - now) / 1000) };
  }
  if (bucket.resetAt <= now) {
    bucket.count = 0;
    bucket.resetAt = now + windowMs;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    bucket.blockedUntil = now + Math.min(15 * 60_000, windowMs * 2);
    return { allowed: false, retryAfterSeconds: Math.ceil((bucket.blockedUntil - now) / 1000) };
  }
  buckets.set(key, bucket);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function telegramHref(value: string): string | null {
  const clean = value.trim();
  if (/^@[A-Za-z0-9_]{5,32}$/.test(clean)) {
    return `https://t.me/${clean.slice(1)}`;
  }
  return null;
}
