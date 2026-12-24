export function isHttps(request: Request) {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return forwarded ? forwarded === "https" : new URL(request.url).protocol === "https:";
}

export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return (forwarded || request.headers.get("x-real-ip") || "local").slice(0, 64);
}

/** CSRF defence: browsers set Sec-Fetch-Site themselves and pages cannot forge it. */
export function isSameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
