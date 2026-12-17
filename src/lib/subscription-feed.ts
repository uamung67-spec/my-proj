import crypto from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { brandingSettings, cleanIps, clientConfigs, configNodeAssignments, nodes, resellers } from "@/db/schema";
import { buildConfigRemark, buildProxyUri, daysUntil, roundGb, sanitizeHexColor } from "@/lib/utils";
import { buildCustomSubscriptionDocument, buildXrayCustomProfile } from "@/lib/xray-config";
import { isAgentReady } from "@/lib/node-readiness";

export class SubscriptionFeedError extends Error {
  status: number;
  code: string;
  constructor(message: string, code: string, status = 503) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function rotatingAddresses(nodeId: number, routeMode: "direct" | "cdn", fallback: string, enabled: boolean) {
  if (!enabled) return [fallback];
  return db.transaction(async (tx) => {
    const [lockedNode] = await tx.select({ rotationCursor: nodes.rotationCursor }).from(nodes).where(eq(nodes.id, nodeId)).for("update").limit(1);
    const candidates = await tx.select().from(cleanIps).where(and(
      eq(cleanIps.nodeId, nodeId),
      eq(cleanIps.routeMode, routeMode),
      eq(cleanIps.status, "healthy"),
    )).orderBy(asc(cleanIps.latencyMs), asc(cleanIps.id));
    if (!candidates.length) return [fallback];
    const start = (lockedNode?.rotationCursor ?? 0) % candidates.length;
    const count = Math.min(2, candidates.length);
    const selected = Array.from({ length: count }, (_, i) => candidates[(start + i) % candidates.length]);
    const nextCursor = (start + 1) % candidates.length;
    await tx.update(nodes).set({ rotationCursor: nextCursor }).where(eq(nodes.id, nodeId));
    const now = new Date();
    for (const row of selected) {
      await tx.update(cleanIps).set({ selectionCount: row.selectionCount + 1, lastSelectedAt: now }).where(eq(cleanIps.id, row.id));
    }
    return selected.map((row) => row.address);
  });
}

function parseShortIds(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && /^(?:[0-9a-fA-F]{2}){0,8}$/.test(item));
  } catch {
    return [];
  }
}

export interface RotatingSubscriptionLink {
  nodeId: number;
  name: string;
  code: string;
  flagEmoji: string;
  country: string;
  protocol: string;
  latencyMs: number;
  status: string;
  remark: string;
  uri: string;
}

export async function buildRotatingCustomFeed(token: string): Promise<{
  body: string;
  profileCount: number;
  configId: number;
  config: { id: number; clientName: string; remark: string; subToken: string; protocol: string; allLocations: boolean; allocatedGb: number; usedGb: number; remainingGb: number; usedPercent: number; status: string; expiresAt: Date; daysLeft: number };
  brand: { name: string; pageTitle: string; logoUrl: string; primaryColor: string; secondaryColor: string; accentColor: string; welcomeText: string; remarkPrefix: string; subDomain: string; supportTelegram: string; isResellerBranded: boolean };
  links: RotatingSubscriptionLink[];
}> {
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(token)) throw new SubscriptionFeedError("توکن ساب نامعتبر است.", "INVALID_TOKEN", 400);
  const [config] = await db.select().from(clientConfigs).where(eq(clientConfigs.subToken, token)).limit(1);
  if (!config || config.status !== "active") throw new SubscriptionFeedError("اشتراک فعال یافت نشد.", "SUBSCRIPTION_NOT_FOUND", 404);
  if (config.engineProvisionStatus === "provisioned" && (config.allocatedGb <= config.usedGb || config.expiresAt.getTime() <= Date.now())) {
    throw new SubscriptionFeedError("حجم یا مهلت اشتراک تمام شده است.", "SUBSCRIPTION_EXHAUSTED", 410);
  }
  if (config.engineProvisionStatus !== "provisioned") {
    throw new SubscriptionFeedError("کانفیگ هنوز در هستهٔ Xray provision نشده است؛ تا اتصال و تأیید نود، هیچ تنظیمات اتصال تحویل داده نمی‌شود.", "ENGINE_NOT_PROVISIONED", 503);
  }

  const assignments = await db.select().from(configNodeAssignments).where(and(
    eq(configNodeAssignments.configId, config.id),
    eq(configNodeAssignments.provisionStatus, "provisioned"),
  )).orderBy(asc(configNodeAssignments.nodeId));
  if (!assignments.length) throw new SubscriptionFeedError("برای این کانفیگ نود provisionشده وجود ندارد.", "NO_PROVISIONED_NODES", 503);

  const [brand] = await db.select().from(brandingSettings).limit(1);
  const [reseller] = await db.select().from(resellers).where(eq(resellers.id, config.resellerId)).limit(1);
  const prefix = (reseller?.customRemarkPrefix || "").trim() || brand?.remarkPrefix || "Sonic";
  const profiles: ReturnType<typeof buildXrayCustomProfile>[] = [];
  const links: RotatingSubscriptionLink[] = [];

  for (const assignment of assignments) {
    const [node] = await db.select().from(nodes).where(eq(nodes.id, assignment.nodeId)).limit(1);
    if (!node || !isAgentReady(node) || node.agentCoreEpoch !== assignment.verifiedEpoch) continue;
    const routeMode = node.transportMode === "xhttp_tls" ? "cdn" : "direct";
    const addresses = await rotatingAddresses(node.id, routeMode, node.host, node.cleanIpRotationEnabled);
    const shortIds = parseShortIds(node.realityShortIds);
    if (node.transportMode === "reality" && (!node.realityPublicKey || !shortIds.length)) continue;

    for (let i = 0; i < addresses.length; i++) {
      const address = addresses[i];
      const location = `${node.flagEmoji} ${node.code}`;
      const remark = buildConfigRemark(prefix, location, config.customRemark || config.clientName);
      const displayName = addresses.length > 1 ? `${remark} | مسیر ${i + 1}` : remark;
      const shortId = shortIds.length ? shortIds[(node.rotationCursor + i) % shortIds.length] : "";
      try {
        const mode = node.transportMode === "xhttp_tls" ? "xhttp_tls" : "reality";
        const protocol = mode === "reality" ? "VLESS Reality" : "VLESS XHTTP TLS";
        profiles.push(buildXrayCustomProfile({
          name: displayName,
          address,
          port: node.port,
          uuid: config.uuid,
          sni: node.sni,
          transportMode: mode,
          realityPublicKey: node.realityPublicKey,
          realityShortId: shortId,
          realityFingerprint: node.realityFingerprint,
          xhttpPath: node.xhttpPath,
        }));
        links.push({
          nodeId: node.id,
          name: node.name,
          code: node.code,
          flagEmoji: node.flagEmoji,
          country: node.country,
          protocol,
          latencyMs: node.latencyMs,
          status: node.status,
          remark: displayName,
          uri: buildProxyUri({
            protocol,
            uuid: config.uuid,
            host: address,
            port: node.port,
            sni: node.sni,
            remark: displayName,
            transportMode: mode,
            realityPublicKey: node.realityPublicKey,
            realityShortId: shortId,
            fingerprint: node.realityFingerprint,
            xhttpPath: node.xhttpPath,
          }),
        });
      } catch (error) {
        if (error instanceof Error) throw new SubscriptionFeedError(`پروفایل نود ${node.code} معتبر نیست: ${error.message}`, "INVALID_NODE_PROFILE", 503);
        throw error;
      }
    }
  }

  if (!profiles.length) throw new SubscriptionFeedError("هیچ پروفایل Xray معتبر و provisionشده‌ای برای این اشتراک نیست.", "NO_VALID_PROFILES", 503);
  // The config may have entered revocation while profiles were assembled.
  const [latest] = await db.select({ status: clientConfigs.status, usedGb: clientConfigs.usedGb, expiresAt: clientConfigs.expiresAt }).from(clientConfigs)
    .where(eq(clientConfigs.id, config.id));
  if (!latest || latest.status !== "active") throw new SubscriptionFeedError("اشتراک فعال یافت نشد.", "SUBSCRIPTION_NOT_FOUND", 404);
  if (latest.usedGb >= config.allocatedGb || latest.expiresAt.getTime() <= Date.now()) {
    throw new SubscriptionFeedError("حجم یا مهلت اشتراک تمام شده است.", "SUBSCRIPTION_EXHAUSTED", 410);
  }
  const body = buildCustomSubscriptionDocument(profiles);
  const usedPercent = config.allocatedGb > 0 ? Math.min(100, Math.round((config.usedGb / config.allocatedGb) * 100)) : 0;
  const effectiveBrand = {
    name: (reseller?.customBrandName || "").trim() || brand?.brandName || "Sonic Panel",
    pageTitle: (reseller?.customBrandName || "").trim() ? `پورتال اشتراک ${reseller?.customBrandName}` : brand?.subPageTitle || "پورتال اشتراک Sonic Panel",
    logoUrl: (reseller?.customLogoUrl || "").trim() || brand?.logoUrl || "",
    primaryColor: sanitizeHexColor(reseller?.customPrimaryColor, brand?.primaryColor || "#6366F1"),
    secondaryColor: sanitizeHexColor(brand?.secondaryColor, "#06B6D4"),
    accentColor: sanitizeHexColor(brand?.accentColor, "#10B981"),
    welcomeText: (reseller?.customWelcomeText || "").trim() || brand?.subWelcomeText || "کانفیگ اختصاصی شما آماده اتصال است.",
    remarkPrefix: prefix,
    subDomain: (reseller?.customSubdomain || "").trim() || brand?.subDomain || "",
    supportTelegram: (reseller?.telegramHandle || "").trim() || brand?.supportTelegram || "",
    isResellerBranded: Boolean((reseller?.customBrandName || "").trim()),
  };
  return {
    body,
    profileCount: profiles.length,
    configId: config.id,
    config: {
      id: config.id,
      clientName: config.clientName,
      remark: config.remark,
      subToken: config.subToken,
      protocol: config.protocol,
      allLocations: config.allLocations,
      allocatedGb: roundGb(config.allocatedGb),
      usedGb: roundGb(config.usedGb),
      remainingGb: roundGb(Math.max(0, config.allocatedGb - config.usedGb)),
      usedPercent,
      status: config.status,
      expiresAt: config.expiresAt,
      daysLeft: daysUntil(config.expiresAt),
    },
    brand: effectiveBrand,
    links,
  };
}

export function hashSubscriptionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function formatSubscriptionUserInfo(params: { usedGb: number; allocatedGb: number; expiresAt: Date | string }) {
  const used = Math.max(0, Math.round(params.usedGb * 1024 * 1024 * 1024));
  const total = Math.max(0, Math.round(params.allocatedGb * 1024 * 1024 * 1024));
  const expire = Math.floor(new Date(params.expiresAt).getTime() / 1000);
  return `upload=0; download=${used}; total=${total}; expire=${expire}`;
}
