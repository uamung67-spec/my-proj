import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { nodes, nodeEnrollTokens } from "@/db/schema";
import { eq, and, isNull, gt } from "drizzle-orm";
import { rateLimit, getRequestIp } from "@/lib/security";
import {
  newRawToken,
  hashToken,
  validateRealityPublicKey,
  validateShortIds,
  validateInboundTag,
  validateNodeHost,
} from "@/lib/node-agent";

const enrollSchema = z.object({
  enrollToken: z.string().min(20).max(120),
  xrayVersion: z.string().min(1).max(80),
  inboundTag: z.string().min(1).max(64),
  transportMode: z.enum(["reality", "xhttp_tls"]),
  realityPublicKey: z.string().max(64).optional().default(""),
  realityShortIds: z.union([z.string().max(500), z.array(z.string().max(20)).max(16)]).optional().default("[]"),
  host: z.string().min(3).max(253),
  port: z.number().int().min(1).max(65535),
  sni: z.string().min(3).max(253),
  xhttpPath: z.string().max(120).optional().default("/"),
});

// Called by the node Agent itself (outbound from VPS). No session cookie.
export async function POST(req: Request) {
  const rl = rateLimit(`agent-enroll:${getRequestIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تعداد درخواست‌ها زیاد است." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "بدنهٔ نامعتبر." }, { status: 400 });
  }
  const parsed = enrollSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "اطلاعات enroll نامعتبر است." }, { status: 400 });
  }
  const d = parsed.data;
  if (!validateInboundTag(d.inboundTag)) {
    return NextResponse.json({ error: "inboundTag نامعتبر است." }, { status: 400 });
  }
  if (!validateNodeHost(d.host) || !validateNodeHost(d.sni)) {
    return NextResponse.json({ error: "host یا sni نامعتبر است." }, { status: 400 });
  }
  const shortIdsRaw = Array.isArray(d.realityShortIds) ? JSON.stringify(d.realityShortIds) : d.realityShortIds;
  if (d.transportMode === "reality") {
    if (!validateRealityPublicKey(d.realityPublicKey)) {
      return NextResponse.json({ error: "کلید عمومی Reality نامعتبر است." }, { status: 400 });
    }
    if (!validateShortIds(shortIdsRaw)) {
      return NextResponse.json({ error: "shortIds نامعتبر است." }, { status: 400 });
    }
  }
  if (d.transportMode === "xhttp_tls" && (!d.xhttpPath.startsWith("/") || d.xhttpPath.length > 120)) {
    return NextResponse.json({ error: "xhttpPath باید با / شروع شود." }, { status: 400 });
  }

  const digest = hashToken(d.enrollToken);
  const result = await db.transaction(async (tx) => {
    const [token] = await tx
      .select()
      .from(nodeEnrollTokens)
      .where(
        and(
          eq(nodeEnrollTokens.tokenHash, digest),
          isNull(nodeEnrollTokens.usedAt),
          gt(nodeEnrollTokens.expiresAt, new Date())
        )
      )
      .for("update")
      .limit(1);
    if (!token) return null;
    const [node] = await tx.select().from(nodes).where(eq(nodes.id, token.nodeId)).for("update").limit(1);
    if (!node) return null;
    // An already enrolled node cannot silently rotate its bearer credential with a
    // previously minted (but still unused) one-time token. Recovery needs a separate
    // administrator flow with explicit revocation and a fresh node identity.
    if (node.agentTokenHash) return { conflictingIdentity: true as const };
    const agentToken = newRawToken();
    const [updated] = await tx
      .update(nodes)
      .set({
        host: d.host.trim(),
        port: d.port,
        sni: d.sni.trim(),
        transportMode: d.transportMode,
        xhttpPath: d.transportMode === "xhttp_tls" ? d.xhttpPath : "/",
        realityPublicKey: d.transportMode === "reality" ? d.realityPublicKey : "",
        realityShortIds: d.transportMode === "reality" ? shortIdsRaw : "[]",
        xrayInboundTag: d.inboundTag,
        xrayVersion: d.xrayVersion.slice(0, 80),
        agentTokenHash: hashToken(agentToken),
        agentLastSeenAt: null,
        agentCoreEpoch: null,
        engineStatus: "unconfigured",
        status: "offline",
        cpuPercent: 0,
        ramPercent: 0,
        latencyMs: 0,
        activeUsers: 0,
        bandwidthUsedGb: 0,
        lastCheckedAt: new Date(),
      })
      .where(eq(nodes.id, node.id))
      .returning({ id: nodes.id, code: nodes.code });
    await tx
      .update(nodeEnrollTokens)
      .set({ usedAt: new Date() })
      .where(eq(nodeEnrollTokens.id, token.id));
    return { node: updated, agentToken };
  });

  if (!result) {
    return NextResponse.json({ error: "توکن ثبت‌نام نامعتبر، منقضی یا قبلاً استفاده‌شده است." }, { status: 400 });
  }
  if ("conflictingIdentity" in result) return NextResponse.json({ error: "برای تغییر تنظیمات این مقصد، نود دیگری بسازید." }, { status: 409 });
  // Raw agent token is returned ONCE. Panel stores only its hash.
  return NextResponse.json({
    ok: true,
    nodeId: result.node.id,
    nodeCode: result.node.code,
    agentToken: result.agentToken,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
