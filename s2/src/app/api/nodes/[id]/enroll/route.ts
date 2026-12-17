import { NextResponse } from "next/server";
import { db } from "@/db";
import { nodes, nodeEnrollTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { mutationGuard, rateLimit, getRequestIp } from "@/lib/security";
import { newRawToken, hashToken } from "@/lib/node-agent";

// POST /api/nodes/[id]/enroll — super_admin issues a one-time enrollment token (24h).
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (session.role !== "super_admin") {
    return NextResponse.json({ error: "فقط ادمین ارشد مجاز است." }, { status: 403 });
  }
  const rl = rateLimit(`node-enroll:${getRequestIp(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تعداد درخواست‌ها زیاد است." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  const { id } = await context.params;
  const nodeId = Number(id);
  if (!Number.isInteger(nodeId) || nodeId <= 0) {
    return NextResponse.json({ error: "شناسه نامعتبر." }, { status: 400 });
  }
  const [node] = await db.select({
    id: nodes.id, code: nodes.code, host: nodes.host, sni: nodes.sni,
    port: nodes.port, inboundTag: nodes.xrayInboundTag, mode: nodes.transportMode,
    credentialHash: nodes.agentTokenHash,
  }).from(nodes).where(eq(nodes.id, nodeId)).limit(1);
  if (!node) return NextResponse.json({ error: "نود یافت نشد." }, { status: 404 });
  if (node.credentialHash) return NextResponse.json({ error: "Agent این نود قبلاً ثبت شده است؛ heartbeat و سرویس Agent را بررسی کنید. ثبت مجدد خودکار امن نیست." }, { status: 409 });
  if (node.mode !== "reality") return NextResponse.json({ error: "نصب‌کنندهٔ این مرحله فقط REALITY مستقیم را پشتیبانی می‌کند؛ XHTTP/TLS به نصب مستقلی نیاز دارد." }, { status: 409 });

  const raw = newRawToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await db.insert(nodeEnrollTokens).values({
    tokenHash: hashToken(raw),
    nodeId,
    expiresAt,
    createdBy: session.userId,
  });
  const origin = process.env.PUBLIC_PANEL_URL ? new URL(process.env.PUBLIC_PANEL_URL).origin : new URL(req.url).origin;
  return NextResponse.json({
    nodeId, nodeCode: node.code,
    enrollToken: raw, // shown once; copied separately and pasted at a hidden terminal prompt
    expiresAt,
    panelUrl: origin,
    host: node.host,
    sni: node.sni,
    port: node.port,
    inboundTag: node.inboundTag,
  }, { headers: { "Cache-Control": "private, no-store", "Pragma": "no-cache" } });
}
