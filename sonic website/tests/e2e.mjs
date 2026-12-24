/**
 * End-to-end checks for the public site and the admin panel against a RUNNING server.
 * Use a throwaway, empty database (no admin yet): the suite creates an owner and edits content.
 *   npm run build && npm start   (in one terminal)
 *   node tests/e2e.mjs           (BASE_URL / DATABASE_URL may be overridden)
 */
import { createRequire } from "node:module";
import crypto from "node:crypto";
const require = createRequire(import.meta.url);
const sharp = require("sharp");
const { Client } = require("pg");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
async function sql(text) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try { return (await db.query(text)).rows; } finally { await db.end(); }
}
let jar = {};
let passed = 0; const failures = [];
const check = (name, ok, detail = "") => { if (ok) passed++; else failures.push(`${name} ${String(detail).slice(0, 300)}`); };
const cookieHeader = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
async function req(path, { method = "GET", json, form, headers = {}, auth = true, redirect = "manual" } = {}) {
  const h = { ...headers };
  if (method !== "GET" && !("origin" in h)) h.origin = BASE;
  if (auth && Object.keys(jar).length) h.cookie = cookieHeader();
  if (json !== undefined) h["content-type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers: h, body: form ?? (json !== undefined ? JSON.stringify(json) : undefined), redirect });
  if (auth) for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); const k = kv.slice(0, i), v = kv.slice(i + 1); if (v) jar[k] = v; else delete jar[k]; }
  const type = res.headers.get("content-type") ?? "";
  const body = type.includes("application/json") ? await res.json() : await res.text();
  return { status: res.status, body, headers: res.headers };
}
const page = (p, o) => req(p, o);

if (!(await req("/admin", { auth: false })).headers.get("location")?.includes("/admin/setup")) {
  console.error("Refusing to run: an admin already exists. Point the suite at an empty test database.");
  process.exit(1);
}

// 1. public pages
check("health", (await req("/api/health")).body.ok === true);
for (const p of ["/", "/projects", "/projects/sonic-farmer", "/projects/sonic-order-maker", "/services", "/services/telegram-bots", "/about", "/contact", "/privacy", "/terms", "/sitemap.xml", "/robots.txt", "/favicon.svg"]) {
  const r = await page(p, { auth: false });
  check(`GET ${p}`, r.status === 200, r.status);
}
const home = (await page("/", { auth: false })).body;
check("home has projects", home.includes("Sonic Farmer") && home.includes("Sonic Order Maker"));
check("home rtl fa", home.includes('lang="fa"') && home.includes('dir="rtl"'));
check("home has sections", ["SONIC چیست؟", "پروژه‌های منتخب", "چه چیزی برایت می‌سازیم؟", "مسیری روشن", "پیش از شروع بدانید", "SONIC در اعداد"].every((s) => home.includes(s)), ["SONIC چیست؟", "پروژه‌های منتخب", "چه چیزی برایت می‌سازیم؟", "مسیری روشن", "پیش از شروع بدانید", "SONIC در اعداد"].filter((s) => !home.includes(s)));
check("no fake testimonials section", !home.includes("از زبان مشتریان"));
check("no telegram link before configured", !home.includes("https://t.me/"));
check("insights disabled => 404", (await page("/insights", { auth: false })).status === 404);
check("404 page", (await page("/nope", { auth: false })).status === 404);
check("missing project 404", (await page("/projects/does-not-exist", { auth: false })).status === 404);
const sm = (await page("/sitemap.xml", { auth: false })).body;
check("sitemap lists projects", sm.includes("/projects/sonic-farmer"), sm.slice(0, 200));

// 2. guards
let r = await page("/admin");
check("admin redirects to setup", [303, 307].includes(r.status) && r.headers.get("location")?.includes("/admin/setup"), `${r.status} ${r.headers.get("location")}`);
check("api 401 without session", (await req("/api/admin/resources/projects")).status === 401);
check("cross-origin blocked", (await req("/api/admin/auth/setup", { method: "POST", json: {}, headers: { origin: "https://evil.example" } })).status === 403);
check("weak password rejected", (await req("/api/admin/auth/setup", { method: "POST", json: { name: "Test", email: "owner@test.dev", password: "short" } })).status === 422);
r = await req("/api/admin/auth/setup", { method: "POST", json: { name: "Test Owner", email: "owner@test.dev", password: "Sonic-Test-12345" } });
check("setup owner", r.status === 200 && jar.sonic_session, JSON.stringify(r.body));
check("setup only once", (await req("/api/admin/auth/setup", { method: "POST", json: { name: "x2", email: "x@test.dev", password: "Sonic-Test-12345" } })).status === 409);

// 3. admin pages render
for (const p of ["/admin", "/admin/projects", "/admin/projects/new", "/admin/projects/1", "/admin/project-categories", "/admin/services", "/admin/services/1", "/admin/service-categories", "/admin/testimonials", "/admin/testimonials/new", "/admin/statistics", "/admin/process", "/admin/faqs", "/admin/posts/new", "/admin/team", "/admin/navigation", "/admin/settings/homepage", "/admin/settings/hero", "/admin/settings/motion", "/admin/settings/about", "/admin/settings/logo", "/admin/settings/theme", "/admin/settings/seo", "/admin/settings/contact", "/admin/settings/general", "/admin/settings/privacy", "/admin/settings/terms", "/admin/media", "/admin/requests", "/admin/history", "/admin/security", "/admin/preview"]) {
  const x = await page(p);
  check(`admin GET ${p}`, x.status === 200 && !String(x.body).includes("Application error"), x.status);
}

// 4. project lifecycle
r = await req("/api/admin/resources/projects", { method: "POST", json: { action: "draft", data: { title: "پروژه آزمایشی E2E", summary: "خلاصه نسخه اول", features: [{ title: "قابلیت الف", description: "توضیح" }], technologies: ["Next.js"], featured: true } } });
check("create draft project", r.status === 201 && r.body.item.status === "draft", JSON.stringify(r.body));
const pid = r.body.item?.id, slug = r.body.item?.slug;
const enc = encodeURIComponent(slug ?? "");
check("draft hidden publicly", (await page(`/projects/${enc}`, { auth: false })).status === 404);
check("draft not in list", !(await page("/projects", { auth: false })).body.includes("پروژه آزمایشی E2E"));
r = await req(`/api/admin/resources/projects/${pid}`, { method: "PUT", json: { action: "publish", data: r.body.item } });
check("publish project", r.status === 200 && r.body.item.status === "published" && r.body.item.publishedAt, JSON.stringify(r.body).slice(0, 200));
let detail = await page(`/projects/${enc}`, { auth: false });
check("published detail visible (persian slug)", detail.status === 200 && detail.body.includes("قابلیت الف"), detail.status);
check("published on home", (await page("/", { auth: false })).body.includes("پروژه آزمایشی E2E"));
r = await req(`/api/admin/resources/projects/${pid}`, { method: "PUT", json: { action: "draft", data: { ...r.body.item, summary: "خلاصه پیش‌نویس جدید" } } });
check("save draft of live item", r.status === 200 && r.body.item.draft?.summary === "خلاصه پیش‌نویس جدید");
detail = await page(`/projects/${enc}`, { auth: false });
check("public keeps old version", detail.body.includes("خلاصه نسخه اول") && !detail.body.includes("خلاصه پیش‌نویس جدید"));
r = await page(`/api/admin/preview?path=${encodeURIComponent("/projects/" + slug)}`);
check("enter preview", r.status === 303 && jar.sonic_preview === "1", r.status);
detail = await page(`/projects/${enc}`);
check("preview shows draft", detail.body.includes("خلاصه پیش‌نویس جدید") && detail.body.includes("حالت پیش‌نمایش"));
await page("/api/admin/preview?exit=1&path=/");
check("exit preview", !jar.sonic_preview);
check("open redirect blocked", (await page("/api/admin/preview?exit=1&path=//evil.example")).headers.get("location") === "/");
r = await req("/api/admin/resources/projects", { method: "POST", json: { action: "publish", data: { title: "Dup", slug: "sonic-farmer" } } });
check("duplicate slug rejected", r.status === 422, r.status);
r = await req("/api/admin/resources/projects", { method: "POST", json: { action: "publish", data: { title: "Bad", demoUrl: "javascript:alert(1)" } } });
check("javascript: url rejected", r.status === 422, r.status);

// 5. media + logo
const png = await sharp({ create: { width: 1600, height: 900, channels: 4, background: "#1f6bff" } }).png().toBuffer();
let fd = new FormData(); fd.append("file", new File([png], "logo.png", { type: "image/png" }));
r = await req("/api/admin/media", { method: "POST", form: fd });
check("upload image -> webp with variants", r.status === 201 && r.body.items[0].mime === "image/webp" && r.body.items[0].variants.length === 2, JSON.stringify(r.body));
const asset = r.body.items?.[0];
let m = await fetch(`${BASE}/media/${asset.id}/${asset.filename}?w=640`);
check("media served", m.status === 200 && m.headers.get("content-type") === "image/webp" && (await sharp(Buffer.from(await m.arrayBuffer())).metadata()).width === 640);
m = await fetch(`${BASE}/media/${asset.id}/${asset.filename}`, { headers: { range: "bytes=0-99" } });
check("range request", m.status === 206 && (await m.arrayBuffer()).byteLength === 100, m.status);
fd = new FormData(); fd.append("file", new File(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'], "x.svg", { type: "image/svg+xml" }));
check("unsafe svg rejected", (await req("/api/admin/media", { method: "POST", form: fd })).status === 415);
fd = new FormData(); fd.append("file", new File(["MZ fake exe"], "x.png", { type: "image/png" }));
check("fake image rejected", (await req("/api/admin/media", { method: "POST", form: fd })).status === 415);
const logoDoc = (await req("/api/admin/documents/logo")).body.published;
r = await req("/api/admin/documents/logo", { method: "POST", json: { action: "publish", data: { ...logoDoc, mainLogoId: asset.id } } });
check("publish logo", r.status === 200, JSON.stringify(r.body));
check("logo applied site-wide", (await page("/contact", { auth: false })).body.includes(`/media/${asset.id}/${asset.filename}`));
r = await req(`/api/admin/resources/projects/${pid}`, { method: "PUT", json: { action: "publish", data: { ...(await req(`/api/admin/resources/projects/${pid}`)).body.item, coverId: asset.id, gallery: [asset.id] } } });
check("cover + gallery", r.status === 200 && (await page(`/projects/${enc}`, { auth: false })).body.includes(asset.filename));

// 6. theme, hero, homepage, contact
const theme = (await req("/api/admin/documents/theme")).body.published;
r = await req("/api/admin/documents/theme", { method: "POST", json: { action: "draft", data: { ...theme, primary: "#aa33ff" } } });
check("theme draft not public", r.status === 200 && !(await page("/", { auth: false })).body.includes("--c-primary:#aa33ff"));
r = await req("/api/admin/documents/theme", { method: "POST", json: { action: "publish" } });
check("publish theme draft", r.status === 200 && (await page("/", { auth: false })).body.includes("--c-primary:#aa33ff"), JSON.stringify(r.body).slice(0, 200));
check("invalid color rejected", (await req("/api/admin/documents/theme", { method: "POST", json: { action: "publish", data: { ...theme, primary: "red;}body{" } } })).status === 422);
const hero = (await req("/api/admin/documents/hero")).body.published;
await req("/api/admin/documents/hero", { method: "POST", json: { action: "publish", data: { ...hero, highlight: "تست‌عنوان‌هیرو" } } });
check("hero text editable", (await page("/", { auth: false })).body.includes("تست‌عنوان‌هیرو"));
const hp = (await req("/api/admin/documents/homepage")).body.published;
const reordered = [...hp.sections.filter((s) => s.key === "faq"), ...hp.sections.filter((s) => s.key !== "faq")].map((s) => (s.key === "identity" ? { ...s, enabled: false } : s));
await req("/api/admin/documents/homepage", { method: "POST", json: { action: "publish", data: { ...hp, sections: reordered } } });
let h2 = (await page("/", { auth: false })).body;
check("sections reorder/disable", !h2.includes("سرعت، دقت و خلاقیت در یک هسته") && h2.indexOf("پیش از شروع بدانید") < h2.indexOf("SONIC چیست؟"));
await req("/api/admin/documents/homepage", { method: "POST", json: { action: "publish", data: hp } });
const contact = (await req("/api/admin/documents/contact")).body.published;
await req("/api/admin/documents/contact", { method: "POST", json: { action: "publish", data: { ...contact, telegramUsername: "@sonic_test", email: "hello@test.dev" } } });
h2 = (await page("/", { auth: false })).body;
check("telegram + mailto everywhere", h2.includes("https://t.me/sonic_test") && h2.includes("mailto:hello@test.dev"));

// 7. contact form
const contactForm = (extra = {}) => { const f = new FormData(); const base = { name: "کاربر تست", contact: "@tester", message: "می‌خواهم یک ربات سفارش‌گیر داشته باشم.", projectType: "ربات تلگرام", elapsed: "5000", ...extra }; for (const [k, v] of Object.entries(base)) f.append(k, v); return f; };
fd = contactForm(); fd.append("attachment", new File(["%PDF-1.4 test"], "brief.pdf", { type: "application/pdf" }));
r = await req("/api/contact", { method: "POST", form: fd, auth: false, headers: { "x-forwarded-for": "10.0.0.1" } });
check("contact submit", r.status === 200, JSON.stringify(r.body));
r = await req("/api/contact", { method: "POST", form: contactForm({ message: "x" }), auth: false, headers: { "x-forwarded-for": "10.0.0.1" } });
check("contact validation", r.status === 422 && r.body.fields?.message);
fd = contactForm(); fd.append("attachment", new File(["#!/bin/sh"], "x.sh"));
check("bad attachment type", (await req("/api/contact", { method: "POST", form: fd, auth: false, headers: { "x-forwarded-for": "10.0.0.2" } })).status === 415);
let codes = [];
for (let i = 0; i < 6; i++) codes.push((await req("/api/contact", { method: "POST", form: contactForm(), auth: false, headers: { "x-forwarded-for": "10.0.0.3" } })).status);
check("contact rate limit", codes.slice(0, 5).every((c) => c === 200) && codes[5] === 429, codes);
const reqPage = (await page("/admin/requests")).body;
check("request visible in panel", reqPage.includes("کاربر تست") && reqPage.includes("brief.pdf"));
const firstId = (await sql("select id from contact_submissions where attachment_name='brief.pdf' order by id desc limit 1"))[0]?.id;
r = await page(`/api/admin/requests/${firstId}/attachment`);
check("attachment download (admin)", r.status === 200 && String(r.body).startsWith("%PDF"), r.status);
check("attachment private", (await page(`/api/admin/requests/${firstId}/attachment`, { auth: false })).status === 401);
r = await req(`/api/admin/requests/${firstId}`, { method: "PATCH", json: { status: "replied", notes: "پاسخ داده شد" } });
check("request status + note", r.status === 200 && r.body.item.status === "replied");

// 8. testimonials, stats, faqs, blog, history
r = await req("/api/admin/resources/testimonials", { method: "POST", json: { action: "publish", data: { name: "نظر آزمایشی", quote: "این یک نظر آزمایشی است." } } });
check("testimonial publish", r.status === 201 && (await page("/", { auth: false })).body.includes("از زبان مشتریان"));
await req(`/api/admin/resources/testimonials/${r.body.item.id}`, { method: "DELETE" });
r = await req("/api/admin/resources/faqs", { method: "POST", json: { action: "publish", data: { question: "سؤال تست؟", answer: "پاسخ تست" } } });
check("faq add", r.status === 201 && (await page("/", { auth: false })).body.includes("سؤال تست؟"));
await req(`/api/admin/resources/faqs/${r.body.item.id}`, { method: "DELETE" });
r = await req("/api/admin/resources/faqs", { method: "POST", json: { action: "reorder", ids: [5, 4, 3, 2, 1] } });
check("reorder", r.status === 200 && (await req("/api/admin/resources/faqs")).body.items[0].id === 5);
const general = (await req("/api/admin/documents/general")).body.published;
await req("/api/admin/documents/general", { method: "POST", json: { action: "publish", data: { ...general, blogEnabled: true } } });
r = await req("/api/admin/resources/posts", { method: "POST", json: { action: "publish", data: { title: "مقاله تست", content: "## تیتر\n\n**متن** و [لینک](https://example.com)\n\n- مورد" } } });
const postPage = await page(`/insights/${encodeURIComponent(r.body.item.slug)}`, { auth: false });
check("blog module + markdown", postPage.status === 200 && postPage.body.includes("<strong>متن</strong>"), postPage.status);
r = await req(`/api/admin/resources/projects/${pid}`, { method: "DELETE" });
check("delete project", r.status === 200 && (await page(`/projects/${enc}`, { auth: false })).status === 404);
const rev = [
  (await sql("select id from content_revisions where entity='projects' and action='delete' order by id desc limit 1"))[0]?.id,
  (await sql("select id from content_revisions where entity='document' and entity_key='theme' order by id desc limit 1"))[0]?.id,
];
r = await req("/api/admin/history", { method: "POST", json: { revisionId: rev[0] } });
check("restore deleted project", r.status === 200 && (await page(`/projects/${enc}`, { auth: false })).status === 200, JSON.stringify(r.body));
r = await req("/api/admin/history", { method: "POST", json: { revisionId: rev[1] } });
check("restore previous theme", r.status === 200 && (await page("/", { auth: false })).body.includes(`--c-primary:${theme.primary}`), JSON.stringify(r.body));

// preview-screen publishing, media replace/delete, malformed input
const seoDoc = (await req("/api/admin/documents/seo")).body.published;
await req("/api/admin/documents/seo", { method: "POST", json: { action: "draft", data: { ...seoDoc, defaultTitle: "عنوان تست سئو" } } });
r = await req("/api/admin/documents/seo", { method: "POST", json: { action: "publish" } });
check("publish settings draft without payload", r.status === 200 && (await page("/", { auth: false })).body.includes("<title>عنوان تست سئو</title>"));
const svc = (await req("/api/admin/resources/services/1")).body.item;
await req("/api/admin/resources/services/1", { method: "PUT", json: { action: "draft", data: { ...svc, summary: "خلاصه تازه خدمت" } } });
r = await req("/api/admin/resources/services/1", { method: "PUT", json: { action: "publish" } });
check("publish item draft without payload", r.status === 200 && r.body.item.summary === "خلاصه تازه خدمت" && !r.body.item.draft, JSON.stringify(r.body).slice(0, 200));
const jpg = await sharp({ create: { width: 500, height: 500, channels: 3, background: "#ff3b5c" } }).jpeg().toBuffer();
fd = new FormData(); fd.append("file", new File([jpg], "new.jpg"));
r = await req(`/api/admin/media/${asset.id}`, { method: "POST", form: fd });
check("replace media keeps id", r.status === 200 && r.body.item.id === asset.id && r.body.item.filename !== asset.filename, JSON.stringify(r.body));
check("old media url gone", (await fetch(`${BASE}/media/${asset.id}/${asset.filename}`)).status === 404);
r = await req(`/api/admin/media/${asset.id}`, { method: "DELETE" });
check("delete media, site still renders", r.status === 200 && (await page("/contact", { auth: false })).status === 200);
check("malformed preview path handled", (await page("/api/admin/preview?exit=1&path=/%25E0")).status === 303);

// 9. security: 2FA, rate limit, cookies, backup, logout
r = await req("/api/admin/security", { method: "POST", json: { action: "totp-start" } });
check("totp start + qr", r.status === 200 && r.body.qr?.startsWith("data:image/png"));
const b32 = (s) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const out = []; for (const c of s) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
const code = (secret) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = crypto.createHmac("sha1", b32(secret)).update(c).digest(); const o = h[h.length - 1] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); };
const secret = r.body.secret;
r = await req("/api/admin/security", { method: "POST", json: { action: "totp-enable", code: code(secret) } });
check("totp enable", r.status === 200, JSON.stringify(r.body));
const backup = await page("/api/admin/backup");
check("backup export", backup.status === 200 && JSON.stringify(backup.body).includes("contactSubmissions") && !JSON.stringify(backup.body).includes("passwordHash"));
r = await req("/api/admin/auth/logout", { method: "POST" });
check("logout", r.status === 200 && (await req("/api/admin/resources/projects")).status === 401);
r = await req("/api/admin/auth/login", { method: "POST", json: { email: "owner@test.dev", password: "Sonic-Test-12345" } });
check("login asks 2fa", r.body.requiresCode === true && !jar.sonic_session);
r = await req("/api/admin/auth/login", { method: "POST", json: { email: "owner@test.dev", password: "Sonic-Test-12345", code: code(secret) }, headers: { "x-forwarded-proto": "https" } });
const setCookie = r.headers.getSetCookie().join(" ");
check("login with 2fa", r.status === 200 && jar.sonic_session);
check("https cookie flags", /HttpOnly/i.test(setCookie) && /Secure/i.test(setCookie) && /SameSite=none/i.test(setCookie) && /Partitioned/i.test(setCookie), setCookie);
codes = [];
for (let i = 0; i < 6; i++) codes.push((await req("/api/admin/auth/login", { method: "POST", auth: false, json: { email: "nobody@test.dev", password: "wrong-password-1" }, headers: { "x-forwarded-for": "10.9.9.9" } })).status);
check("login rate limit", codes[5] === 429 && codes[0] === 401, codes);

console.log(`PASSED ${passed}, FAILED ${failures.length}`);
for (const f of failures) console.log("✗", f);
process.exit(failures.length ? 1 : 0);
