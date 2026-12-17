import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const OLD_ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || "";
const NEW_ADMIN_PASSWORD = "SonicStage1!2026Secure";
let passed = 0;

type Jar = { cookie: string };
async function request(path: string, options: RequestInit = {}, jar?: Jar) {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (jar?.cookie) headers.set("Cookie", jar.cookie);
  const res = await fetch(`${BASE}${path}`, { ...options, headers, redirect: "manual" });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  const setCookie = res.headers.get("set-cookie");
  if (jar && setCookie) jar.cookie = setCookie.split(";")[0];
  return { res, json, text };
}
function check(name: string, condition: boolean) {
  assert.ok(condition, name);
  passed += 1;
  console.log(`PASS ${String(passed).padStart(2, "0")} ${name}`);
}
function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0; const bytes: number[] = [];
  for (const char of secret.toUpperCase()) {
    const idx = alphabet.indexOf(char); value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hmac = crypto.createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const off = hmac[hmac.length - 1] & 15;
  const n = ((hmac[off] & 127) << 24) | ((hmac[off + 1] & 255) << 16) | ((hmac[off + 2] & 255) << 8) | (hmac[off + 3] & 255);
  return String(n % 1000000).padStart(6, "0");
}

async function main() {
  assert.ok(OLD_ADMIN_PASSWORD, "TEST_ADMIN_PASSWORD is required");
  assert.ok(process.env.TEST_RESELLER_PASSWORD, "TEST_RESELLER_PASSWORD is required");
  const admin: Jar = { cookie: "" };
  const reseller: Jar = { cookie: "" };

  let r = await request("/api/health"); check("health endpoint", r.res.status === 200 && r.json.ok);
  r = await request("/login"); check("login page renders", r.res.status === 200);
  const headers = r.res.headers;
  check("CSP header present", Boolean(headers.get("content-security-policy")?.includes("default-src 'self'")));
  check("X-Frame-Options DENY", headers.get("x-frame-options") === "DENY");
  check("nosniff enabled", headers.get("x-content-type-options") === "nosniff");
  check("Referrer-Policy present", Boolean(headers.get("referrer-policy")));
  check("Permissions-Policy present", Boolean(headers.get("permissions-policy")));
  check("X-Powered-By removed", !headers.get("x-powered-by"));

  r = await request("/api/dashboard"); check("anonymous dashboard allowed", r.res.status === 200);
  check("anonymous dashboard hides resellers", Array.isArray(r.json.resellerBreakdown) && r.json.resellerBreakdown.length === 0);
  check("anonymous dashboard hides subscription token", r.json.summary.sampleSubToken === "");
  check("anonymous dashboard hides alerts", r.json.recentAlerts.length === 0);
  check("anonymous dashboard redacts node hosts", r.json.nodes.every((n: any) => !("host" in n)));
  r = await request("/api/nodes"); check("anonymous nodes blocked", r.res.status === 401);
  r = await request("/api/updates"); check("anonymous updates blocked", r.res.status === 401);
  r = await request("/api/security"); check("anonymous security blocked", r.res.status === 401);
  r = await request("/api/configs", { method: "POST", body: "{}" }); check("anonymous config creation blocked", r.res.status === 401);
  r = await request("/api/contact", { method: "POST", body: "{}" }); check("no automatic purchase-request endpoint", r.res.status === 405);

  r = await request("/api/auth/login", { method: "POST", headers: { Origin: "https://evil.example" }, body: JSON.stringify({ identifier: "admin", password: "wrong" }) });
  check("cross-site login rejected", r.res.status === 403);

  for (let i = 0; i < 11; i++) {
    r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "missing-rate-limit-user", password: "wrong-password" }) });
  }
  check("brute force rate limited", r.res.status === 429 && Boolean(r.res.headers.get("retry-after")));

  r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "admin@hastepanel.local", password: OLD_ADMIN_PASSWORD }) }, admin);
  check("legacy admin can log in", r.res.status === 200);
  check("legacy admin forced to change password", r.json.mustChangePassword === true);
  r = await request("/api/resellers", {}, admin); check("protected API blocked before password change", r.res.status === 401);

  r = await request("/api/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: OLD_ADMIN_PASSWORD, newPassword: "short" }) }, admin);
  check("weak new password rejected", r.res.status === 400);
  r = await request("/api/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: OLD_ADMIN_PASSWORD, newPassword: NEW_ADMIN_PASSWORD }) }, admin);
  check("strong password accepted", r.res.status === 200);
  r = await request("/api/auth/me", {}, admin); check("new session valid", r.res.status === 200 && r.json.user.mustChangePassword === false);
  check("session hash not exposed", !("sessionId" in (r.json.user || {})));

  r = await request("/api/security", {}, admin); check("admin security settings accessible", r.res.status === 200);
  check("security GET exposes no TOTP secret/code", !("admin2fa" in r.json));
  r = await request("/api/security", { method: "PATCH", body: JSON.stringify({ settings: { adminTelegramId: "@sonic_admin" } }) }, admin);
  check("admin Telegram ID saved", r.res.status === 200 && r.json.settings.adminTelegramId === "@sonic_admin");
  r = await request("/api/contact"); check("public contact reflects admin setting", r.json.configured && r.json.value === "@sonic_admin" && r.json.href === "https://t.me/sonic_admin");
  r = await request("/api/security", { method: "PATCH", body: JSON.stringify({ settings: { adminTelegramId: "javascript:alert(1)" } }) }, admin);
  check("invalid Telegram ID rejected", r.res.status === 400);
  r = await request("/api/security", { method: "PATCH", body: JSON.stringify({ settings: { adminTelegramId: "" } }) }, admin);

  r = await request("/api/security/2fa", {}, admin); const initial2fa = r.json;
  check("2FA initially disabled", r.res.status === 200 && initial2fa.enabled === false);
  r = await request("/api/security/2fa", { method: "POST", body: JSON.stringify({ action: "setup" }) }, admin);
  const setup = r.json;
  check("2FA setup returns one-time secret", r.res.status === 200 && /^[A-Z2-7]{20,}$/.test(setup.secret));
  check("2FA setup returns recovery codes", setup.recoveryCodes.length === 8);
  r = await request("/api/security/2fa", {}, admin);
  check("2FA GET never returns secret", !("secret" in r.json) && !("currentCodeHint" in r.json));
  const code = totp(setup.secret);
  r = await request("/api/security/2fa", { method: "POST", body: JSON.stringify({ action: "enable", code }) }, admin);
  check("valid TOTP enables 2FA", r.res.status === 200 && r.json.enabled === true);

  const replay: Jar = { cookie: "" };
  r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "admin@hastepanel.local", password: NEW_ADMIN_PASSWORD, totpCode: code }) }, replay);
  check("replayed TOTP rejected", r.res.status === 401);
  r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "admin@hastepanel.local", password: NEW_ADMIN_PASSWORD, recoveryCode: setup.recoveryCodes[0] }) }, replay);
  check("recovery code logs in", r.res.status === 200);
  r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "admin@hastepanel.local", password: NEW_ADMIN_PASSWORD, recoveryCode: setup.recoveryCodes[0] }) });
  check("used recovery code rejected", r.res.status === 401);
  r = await request("/api/security/2fa", { method: "POST", body: JSON.stringify({ action: "disable", password: NEW_ADMIN_PASSWORD, code: setup.recoveryCodes[1] }) }, replay);
  check("2FA disable requires password and recovery code", r.res.status === 200 && r.json.enabled === false);
  r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "admin@hastepanel.local", password: NEW_ADMIN_PASSWORD, recoveryCode: setup.recoveryCodes[1] }) });
  check("after disabling 2FA password-only login works", r.res.status === 200);

  r = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: "parsa@hastepanel.local", password: process.env.TEST_RESELLER_PASSWORD || "" }) }, reseller);
  check("reseller login works for isolation test", r.res.status === 200);
  if (r.json?.mustChangePassword) {
    const nextResellerPassword = `${process.env.TEST_RESELLER_PASSWORD || ""}2!`;
    r = await request("/api/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: process.env.TEST_RESELLER_PASSWORD, newPassword: nextResellerPassword }) }, reseller);
    check("reseller forced password change works", r.res.status === 200);
  }
  r = await request("/api/notifications", {}, reseller);
  check("reseller sees only own notifications", r.json.notifications.every((n: any) => n.resellerId === 1));
  r = await request("/api/dashboard", {}, reseller);
  check("reseller dashboard alerts scoped", r.json.recentAlerts.every((n: any) => n.resellerId === 1));
  r = await request("/api/resellers", {}, reseller);
  check("reseller list limited to self", r.json.resellers.length === 1);
  check("internal notes removed", !("notes" in r.json.resellers[0]));
  r = await request("/api/resellers/3", {}, reseller); check("cross-tenant detail blocked", r.res.status === 403);
  r = await request("/api/nodes", {}, reseller);
  check("reseller node options redacted", r.res.status === 200 && r.json.nodes.every((n: any) => !("host" in n) && !("sni" in n)));
  r = await request("/api/nodes/1/ping", { method: "POST", body: "{}" }, reseller); check("reseller cannot ping nodes", r.res.status === 403);
  r = await request("/api/security", {}, reseller); check("reseller cannot read security settings", r.res.status === 403);
  r = await request("/api/updates", {}, reseller); check("reseller cannot read update infra", r.res.status === 403);
  r = await request("/api/notifications", { method: "PATCH", body: JSON.stringify({ markAllRead: true }) }, reseller);
  check("scoped mark-all-read accepted", r.res.status === 200);

  r = await request("/api/configs", { method: "POST", body: JSON.stringify({ resellerId: 2, allLocations: false, clientName: "test", allocatedGb: 10, durationDays: 30 }) }, reseller);
  check("missing node rejected", r.res.status === 400);
  r = await request("/api/auth/bootstrap", { method: "POST", body: JSON.stringify({ token: "x".repeat(32), email: "x@example.com", username: "xxxxx", password: NEW_ADMIN_PASSWORD }) });
  check("bootstrap blocked when admin exists", r.res.status === 409);
  r = await request("/api/auth/bootstrap", { method: "POST", body: JSON.stringify({ token: "x".repeat(32), email: "x@example.com", username: "xxxxx", password: NEW_ADMIN_PASSWORD }) });
  check("bootstrap remains closed after admin exists", r.res.status === 409);

  const terminatedToken = process.env.TEST_TERMINATED_TOKEN || "";
  if (terminatedToken) {
    r = await request(`/api/sub/${terminatedToken}`);
    check("terminated subscription delivers no config", r.res.status === 404);
    r = await request(`/api/sub/${terminatedToken}/custom`);
    check("terminated subscription has no custom JSON", r.res.status === 404);
    r = await request(`/api/sub/${terminatedToken}/raw`);
    check("terminated subscription has no raw feed", r.res.status === 404);
  }

  console.log(`\n${passed} Stage 1 security checks passed.`);
}
main().catch((error) => { console.error(error); process.exit(1); });
