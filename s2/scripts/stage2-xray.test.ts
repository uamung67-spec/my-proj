import "dotenv/config";
import assert from "node:assert/strict";
import { buildXrayCustomProfile, buildCustomSubscriptionDocument } from "../src/lib/xray-config";
import { buildProxyUri } from "../src/lib/utils";
import { probeXrayApi, XrayCoreError } from "../src/lib/xray-core";
import { buildRotatingCustomFeed, rotatingAddresses, SubscriptionFeedError } from "../src/lib/subscription-feed";
import { db } from "../src/db";
import { nodes, cleanIps } from "../src/db/schema";
import { eq } from "drizzle-orm";

let passed = 0;
function check(name: string, condition: boolean) {
  assert.ok(condition, name);
  passed += 1;
  console.log(`PASS ${String(passed).padStart(2, "0")} ${name}`);
}

const UUID = "11111111-2222-4333-8444-555555555555";
const REALITY_KEY = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_";

function realityProfile() {
  return buildXrayCustomProfile({
    name: "Sonic | 🇩🇪 DE-FRA-1 | تست",
    address: "185.212.44.10",
    port: 443,
    uuid: UUID,
    sni: "www.microsoft.com",
    transportMode: "reality",
    realityPublicKey: REALITY_KEY,
    realityShortId: "a1b2c3d4",
    realityFingerprint: "chrome",
  });
}

async function main() {
  // --- 1. Reality profile structure ---
  const reality = realityProfile();
  check("reality profile remarks preserved", reality.remarks.includes("DE-FRA-1"));
  check("reality profile has no log debug", reality.log.loglevel === "warning");
  const realityOut = reality.outbounds.find((o) => o.tag === "sonic-proxy") as Record<string, any>;
  check("reality outbound uses vision flow", realityOut.settings.flow === "xtls-rprx-vision");
  check("reality outbound has public key only", realityOut.streamSettings.realitySettings.password === REALITY_KEY);
  check("reality outbound has shortId", realityOut.streamSettings.realitySettings.shortId === "a1b2c3d4");
  check("reality settings has no privateKey field", !("privateKey" in realityOut.streamSettings.realitySettings));
  check("inbounds are loopback only", reality.inbounds.every((i) => i.listen === "127.0.0.1"));
  check("no script/webhook anywhere", !JSON.stringify(reality).includes("script") && !JSON.stringify(reality).includes("webhook"));
  const rules = reality.routing.rules as Array<Record<string, any>>;
  const dnsRule = rules.find((r) => Array.isArray(r.inboundTag) && (r.inboundTag as string[]).includes("dns-inbound"));
  check("dns queries forced through proxy", dnsRule?.outboundTag === "sonic-proxy");
  const directRule = rules.find((r) => Array.isArray(r.ip) && (r.ip as string[]).includes("geoip:private"));
  check("private ips stay direct", directRule?.outboundTag === "sonic-direct");
  check("bittorrent blocked", rules.some((r) => r.outboundTag === "sonic-block" && Array.isArray(r.protocol) && (r.protocol as string[]).includes("bittorrent")));

  // --- 2. XHTTP/TLS profile (CDN path) ---
  const xhttp = buildXrayCustomProfile({
    name: "Sonic | 🇳🇱 NL-AMS-1 | تست",
    address: "cdn.example.com",
    port: 443,
    uuid: UUID,
    sni: "cdn.example.com",
    transportMode: "xhttp_tls",
    xhttpPath: "/xh-7f3a",
  });
  const xhttpOut = xhttp.outbounds.find((o) => o.tag === "sonic-proxy") as Record<string, any>;
  check("xhttp network selected", xhttpOut.streamSettings.network === "xhttp");
  check("xhttp uses tls not reality", xhttpOut.streamSettings.security === "tls");
  check("xhttp path applied", xhttpOut.streamSettings.xhttpSettings.path === "/xh-7f3a");
  check("xhttp has no vision flow", !("flow" in xhttpOut.settings));
  check("xhttp host matches sni", xhttpOut.streamSettings.xhttpSettings.host === "cdn.example.com");

  // --- 3. Rejections ---
  const rejects = (fn: () => unknown, code: string) => {
    try { fn(); return false; } catch (e) { return (e as Error).message === code; }
  };
  check("rejects invalid address", rejects(() => buildXrayCustomProfile({ name: "x", address: "not an address!", port: 443, uuid: UUID, sni: "a.com", transportMode: "reality", realityPublicKey: REALITY_KEY, realityShortId: "a1" }), "INVALID_XRAY_ADDRESS"));
  check("rejects invalid uuid", rejects(() => buildXrayCustomProfile({ name: "x", address: "1.2.3.4", port: 443, uuid: "nope", sni: "a.com", transportMode: "reality", realityPublicKey: REALITY_KEY, realityShortId: "a1" }), "INVALID_XRAY_UUID"));
  check("rejects odd-length shortId", rejects(() => buildXrayCustomProfile({ name: "x", address: "1.2.3.4", port: 443, uuid: UUID, sni: "a.com", transportMode: "reality", realityPublicKey: REALITY_KEY, realityShortId: "abc" }), "INVALID_REALITY_SHORT_ID"));
  check("rejects missing reality key", rejects(() => buildXrayCustomProfile({ name: "x", address: "1.2.3.4", port: 443, uuid: UUID, sni: "a.com", transportMode: "reality" }), "INVALID_REALITY_PUBLIC_KEY"));
  check("rejects invalid sni", rejects(() => buildXrayCustomProfile({ name: "x", address: "1.2.3.4", port: 443, uuid: UUID, sni: "bad sni", transportMode: "xhttp_tls", xhttpPath: "/" }), "INVALID_XRAY_SNI"));

  // --- 4. Share links ---
  const uri = buildProxyUri({ protocol: "VLESS Reality", uuid: UUID, host: "185.212.44.10", port: 443, sni: "www.microsoft.com", remark: "Sonic | DE | تست", transportMode: "reality", realityPublicKey: REALITY_KEY, realityShortId: "a1b2c3d4" });
  check("share link uses reality security", uri.includes("security=reality"));
  check("share link carries real public key", uri.includes(`pbk=${encodeURIComponent(REALITY_KEY)}`));
  check("share link has no hardcoded legacy pbk", !uri.includes("4mRz9qK2wT8vN1pX6yL3jC5hB0dF7gS2eA1uI9oP3kM"));
  check("share link preserves uuid", uri.startsWith(`vless://${UUID}@`));
  const noKeys = () => buildProxyUri({ protocol: "VLESS Reality", uuid: UUID, host: "1.2.3.4", port: 443, sni: "a.com", remark: "x", transportMode: "reality" });
  check("share link without node keys rejected", rejects(noKeys, "REALITY_KEYS_NOT_CONFIGURED"));
  check("share link with fake host rejected", rejects(() => buildProxyUri({ protocol: "VLESS Reality", uuid: UUID, host: "bad host", port: 443, sni: "a.com", remark: "x", transportMode: "reality", realityPublicKey: REALITY_KEY, realityShortId: "a1" }), "INVALID_PROXY_HOST"));

  // --- 5. Document limits ---
  check("empty document rejected", rejects(() => buildCustomSubscriptionDocument([]), "NO_PROVISIONED_PROFILES"));
  check("oversized document rejected", rejects(() => buildCustomSubscriptionDocument(Array.from({ length: 65 }, () => reality)), "TOO_MANY_PROFILES"));
  const doc = JSON.parse(buildCustomSubscriptionDocument([reality, xhttp])) as Array<Record<string, unknown>>;
  const docFirst = doc[0] as Record<string, unknown>;
  const docSecond = doc[1] as Record<string, unknown>;
  check("document is an array of full configs", doc.length === 2 && "remarks" in docFirst && "inbounds" in docFirst && "routing" in docSecond && "dns" in docFirst);

  // --- 6. Xray adapter refuses without XRAY_BIN ---
  if (!process.env.XRAY_BIN) {
    let refused = false;
    try { await probeXrayApi("127.0.0.1:10085"); } catch (e) {
      refused = e instanceof XrayCoreError && e.code === "XRAY_NOT_CONFIGURED";
    }
    check("adapter refuses to run without configured binary", refused);
  }
  let loopbackRefused = false;
  try { await probeXrayApi("0.0.0.0:10085"); } catch (e) {
    loopbackRefused = e instanceof XrayCoreError && e.code === "XRAY_API_NOT_LOOPBACK";
  }
  check("adapter refuses non-loopback API address", loopbackRefused);

  // --- 7. Rotating feed is fail-closed ---
  try {
    await buildRotatingCustomFeed("short");
    check("short token rejected", false);
  } catch (e) {
    check("short token rejected", e instanceof SubscriptionFeedError && e.code === "INVALID_TOKEN" && e.status === 400);
  }
  try {
    await buildRotatingCustomFeed("aaaaaaaaaaaaaaaaaaaaaaa");
    check("unknown token rejected", false);
  } catch (e) {
    check("unknown token rejected", e instanceof SubscriptionFeedError && e.code === "SUBSCRIPTION_NOT_FOUND" && e.status === 404);
  }
  try {
    await buildRotatingCustomFeed("parsa-sara-demo");
    check("unprovisioned config yields no fake JSON", false);
  } catch (e) {
    check("unprovisioned config yields no fake JSON", e instanceof SubscriptionFeedError && e.code === "ENGINE_NOT_PROVISIONED" && e.status === 503);
  }

  // --- 8. Round-robin address rotation with stable cursor ---
  let testNodeId = 0;
  try {
    const [created] = await db.insert(nodes).values({
      name: "تست چرخش", code: "TEST-ROT", country: "تست", countryCode: "TS",
      flagEmoji: "🧪", host: "fallback.test", port: 443, protocol: "VLESS Reality", sni: "www.microsoft.com",
      cleanIpRotationEnabled: true,
    }).returning({ id: nodes.id });
    const nodeId = created.id;
    testNodeId = nodeId;
    await db.insert(cleanIps).values([
      { nodeId, address: "104.16.0.1", routeMode: "direct", operatorCode: "GLOBAL", status: "healthy", latencyMs: 40 },
      { nodeId, address: "104.16.0.2", routeMode: "direct", operatorCode: "GLOBAL", status: "healthy", latencyMs: 55 },
      { nodeId, address: "104.16.0.3", routeMode: "direct", operatorCode: "GLOBAL", status: "healthy", latencyMs: 70 },
      { nodeId, address: "198.51.100.9", routeMode: "cdn", operatorCode: "GLOBAL", status: "healthy", latencyMs: 30 },
      { nodeId, address: "104.16.0.9", routeMode: "direct", operatorCode: "GLOBAL", status: "disabled", latencyMs: 10 },
    ]);
    const first = await rotatingAddresses(nodeId, "direct", "fallback.test", true);
    const second = await rotatingAddresses(nodeId, "direct", "fallback.test", true);
    check("rotation returns at most two healthy addresses", first.length === 2 && second.length === 2);
    check("rotation advances cursor between updates", first[0] !== second[0]);
    check("rotation prefers lowest latency first", first[0] === "104.16.0.1");
    check("rotation excludes disabled and other-route rows", !first.includes("104.16.0.9") && !first.includes("198.51.100.9"));
    const fallback = await rotatingAddresses(nodeId, "direct", "fallback.test", false);
    check("disabled rotation falls back to node host", fallback.length === 1 && fallback[0] === "fallback.test");
    const cdn = await rotatingAddresses(nodeId, "cdn", "fallback.test", true);
    check("cdn route uses cdn pool only", cdn.length === 1 && cdn[0] === "198.51.100.9");
    const empty = await rotatingAddresses(nodeId + 999999, "direct", "only.fallback", true);
    check("unknown node falls back safely", empty[0] === "only.fallback");
  } finally {
    if (testNodeId) await db.delete(nodes).where(eq(nodes.id, testNodeId));
  }

  console.log(`\n${passed} Stage 2-A checks passed.`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
