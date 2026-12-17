import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { nodes } from "@/db/schema";
import { rateLimit, getRequestIp } from "@/lib/security";
import { authenticateAgent } from "@/lib/node-agent";
import { coreEpochSchema } from "@/lib/node-sync";
import { AGENT_PROTOCOL } from "@/lib/node-readiness";

const heartbeat = z.discriminatedUnion("xrayRunning", [
  z.object({ xrayRunning: z.literal(true), coreEpoch: coreEpochSchema, xrayVersion: z.string().trim().min(1).max(80), cpuPercent: z.number().min(0).max(100), ramPercent: z.number().min(0).max(100) }),
  z.object({ xrayRunning: z.literal(false), xrayVersion: z.string().trim().min(1).max(80), cpuPercent: z.number().min(0).max(100), ramPercent: z.number().min(0).max(100) }),
]);
const privateHeaders = { "Cache-Control": "private, no-store" };

export async function POST(req: Request) {
  const limit = rateLimit(`agent-hb:${getRequestIp(req)}`, 240, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "تعداد درخواست‌ها زیاد است." }, {
    status: 429, headers: { ...privateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
  });
  const identity = await authenticateAgent(req);
  if (!identity) return NextResponse.json({ error: "احراز هویت Agent نامعتبر است." }, { status: 401, headers: privateHeaders });
  if (req.headers.get("x-sonic-agent-protocol") !== AGENT_PROTOCOL) {
    return NextResponse.json({ error: "Agent باید به نسخهٔ صف جدید به‌روزرسانی شود." }, { status: 426, headers: privateHeaders });
  }
  const parsed = heartbeat.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "متریک یا نسخهٔ اجرای هسته نامعتبر است." }, { status: 400, headers: privateHeaders });
  const data = parsed.data;
  const now = new Date();
  const [updated] = await db.update(nodes).set({
    agentLastSeenAt: now, lastCheckedAt: now, xrayVersion: data.xrayVersion,
    ...(data.xrayRunning ? {
      activeUsers: sql`case when ${nodes.agentCoreEpoch} is distinct from ${data.coreEpoch} then 0 else ${nodes.activeUsers} end`,
      agentCoreEpoch: data.coreEpoch,
    } : {}),
    cpuPercent: Math.round(data.cpuPercent), ramPercent: Math.round(data.ramPercent),
    engineStatus: data.xrayRunning ? "ready" : "degraded", status: data.xrayRunning ? "online" : "degraded",
  }).where(and(eq(nodes.id, identity.id), eq(nodes.agentTokenHash, identity.credentialHash))).returning({ id: nodes.id });
  return updated
    ? NextResponse.json({ ok: true, nodeId: updated.id, serverTime: now.toISOString() }, { headers: privateHeaders })
    : NextResponse.json({ error: "احراز هویت Agent نامعتبر است." }, { status: 401, headers: privateHeaders });
}
