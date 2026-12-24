const numberFormat = new Intl.NumberFormat("fa-IR");
const dateFormat = new Intl.DateTimeFormat("fa-IR", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "Asia/Tehran",
});
const dateTimeFormat = new Intl.DateTimeFormat("fa-IR", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tehran",
});

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function faNumber(value: number) {
  return numberFormat.format(value);
}

export function faDigits(value: string) {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

export function faDate(value: Date | string | null | undefined) {
  return value ? dateFormat.format(new Date(value)) : "";
}

export function faDateTime(value: Date | string | null | undefined) {
  return value ? dateTimeFormat.format(new Date(value)) : "";
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${faNumber(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${faNumber(Math.round(bytes / 1024))} کیلوبایت`;
  return `${faNumber(Math.round((bytes / 1024 / 1024) * 10) / 10)} مگابایت`;
}

export function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\u200c\s_]+/g, "-")
    .replace(/[\u060c\u061b\u061f\u066a-\u066d\u06d4]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

export function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Only relative paths, anchors and well-known schemes — blocks javascript: and data: URLs. */
export function isSafeHref(value: string) {
  return /^(\/(?!\/)|#|https?:\/\/|mailto:|tel:|tg:\/\/)/i.test(value) && !/[\s<>"'`\\]/.test(value);
}

export function telegramHref(username: string, url: string) {
  if (url) return url;
  const handle = username.replace(/^@/, "").trim();
  return handle ? `https://t.me/${encodeURIComponent(handle)}` : "";
}

export function mailtoHref(email: string, subject?: string) {
  if (!email) return "";
  return subject ? `mailto:${email}?subject=${encodeURIComponent(subject)}` : `mailto:${email}`;
}

/** Mixed titles stay RTL when they contain Persian, even if they start with a Latin brand name. */
export function textDir(value: string) {
  return /[\u0600-\u06ff]/.test(value) ? "rtl" : "ltr";
}

export function isExternal(href: string) {
  return /^(https?:|mailto:|tel:|tg:)/i.test(href);
}
