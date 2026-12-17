export function roundGb(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function formatGb(gb: number): string {
  const num = roundGb(gb);
  if (Math.abs(num) >= 1000) {
    const tb = Math.round((num / 1000) * 100) / 100;
    return `${tb.toLocaleString("fa-IR")} TB`;
  }
  return `${num.toLocaleString("fa-IR")} GB`;
}

export function formatGbRaw(gb: number): string {
  return `${roundGb(gb).toLocaleString("fa-IR")} GB`;
}

export function formatToman(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString("fa-IR")} تومان`;
}

export function formatFaDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function formatFaDateTime(
  date: string | Date | null | undefined
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function daysUntil(date: string | Date): number {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = d.getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function buildConfigRemark(
  prefix: string,
  locationCode: string,
  clientName: string
): string {
  const cleanPrefix = (prefix || "HastePanel").trim();
  const cleanClient = clientName.trim().replace(/\s+/g, "-");
  return `${cleanPrefix} | ${locationCode} | ${cleanClient}`;
}

export function buildProxyUri(params: {
  protocol: string;
  uuid: string;
  host: string;
  port: number;
  sni: string;
  remark: string;
  transportMode?: "reality" | "xhttp_tls";
  realityPublicKey?: string;
  realityShortId?: string;
  xhttpPath?: string;
  fingerprint?: string;
}): string {
  const encodedRemark = encodeURIComponent(params.remark);
  if (!/^[A-Za-z0-9.-]{1,253}$/.test(params.host) && !/^[0-9a-fA-F:.]+$/.test(params.host)) {
    throw new Error("INVALID_PROXY_HOST");
  }
  if (!Number.isInteger(params.port) || params.port < 1 || params.port > 65535) {
    throw new Error("INVALID_PROXY_PORT");
  }
  if (!params.protocol.toLowerCase().includes("vless")) {
    throw new Error("UNSUPPORTED_SHARE_LINK_PROTOCOL");
  }
  const mode = params.transportMode ?? "reality";
  const query = new URLSearchParams({
    encryption: "none",
    security: mode === "reality" ? "reality" : "tls",
    sni: params.sni,
    fp: params.fingerprint || "chrome",
    type: mode === "reality" ? "tcp" : "xhttp",
  });
  if (mode === "reality") {
    if (!params.realityPublicKey || !params.realityShortId) {
      throw new Error("REALITY_KEYS_NOT_CONFIGURED");
    }
    query.set("flow", "xtls-rprx-vision");
    query.set("pbk", params.realityPublicKey);
    query.set("sid", params.realityShortId);
  } else {
    if (!params.xhttpPath || !params.xhttpPath.startsWith("/")) {
      throw new Error("XHTTP_PATH_NOT_CONFIGURED");
    }
    query.set("path", params.xhttpPath);
    query.set("mode", "packet-up");
  }
  return `vless://${params.uuid}@${params.host}:${params.port}?${query.toString()}#${encodedRemark}`;
}

export function safeJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function sanitizeHexColor(hex: string | null | undefined, fallback: string): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function txTypeLabel(type: string): string {
  const map: Record<string, string> = {
    rental_grant: "تخصیص اولیه سهمیه اجاره",
    config_reserve: "رزرو حجم برای ساخت کانفیگ",
    config_terminate_refund: "برگشت فوری حجم (قطع توسط فروشنده)",
    config_expiry_refund: "برگشت حجم مصرف‌نشده (پایان مهلت کانفیگ)",
    locked_refund: "برگشت حجم — ثبت ولی قفل (سررسید فروشنده)",
    unlock_on_renewal: "آزادسازی اعتبار قفل‌شده پس از تمدید",
    rental_renewal: "تمدید مهلت و افزایش سهمیه",
    manual_adjust: "اصلاح دستی توسط ادمین ارشد",
  };
  return map[type] ?? type;
}
