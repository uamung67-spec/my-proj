import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { nodes, clientConfigs } from "@/db/schema";
import { asc, eq, and, sql } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { isAgentReady } from "@/lib/node-readiness";

const createNodeSchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(3).max(20),
  country: z.string().min(2).max(40),
  countryCode: z.string().min(2).max(4),
  flagEmoji: z.string().min(1).max(8).optional().default("🌐"),
  host: z.string().min(3).max(160),
  port: z.number().int().min(1).max(65535),
  protocol: z.string().min(2).max(60),
  sni: z.string().min(2).max(120),
  transportMode: z.enum(["reality", "xhttp_tls"]).optional().default("reality"),
  xhttpPath: z.string().max(120).optional().default("/"),
  xrayInboundTag: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/).optional().default("vless-reality-in"),
  bandwidthCapGb: z.number().min(100).max(1000000).optional().default(20000),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  try {
    const allNodes = await db.select().from(nodes).orderBy(asc(nodes.id));
    const configCounts = await db
      .select({
        nodeId: clientConfigs.nodeId,
        count: sql<number>`count(*)::int`,
      })
      .from(clientConfigs)
      .where(and(eq(clientConfigs.status, "active")))
      .groupBy(clientConfigs.nodeId);

    const allLocRow = configCounts.find((c) => c.nodeId === null);
    const allLocCount = allLocRow?.count ?? 0;

    const enriched = allNodes.map((n) => {
      const specific = configCounts.find((c) => c.nodeId === n.id)?.count ?? 0;
      const { agentTokenHash: _agentTokenHash, ...rest } = n;
      return {
        ...rest,
        enrolled: Boolean(n.agentTokenHash),
        agentReady: isAgentReady(n),
        status: isAgentReady(n) ? "online" : n.engineStatus === "degraded" ? "degraded" : "offline",
        activeConfigCount: specific + allLocCount,
        directConfigCount: specific,
        allLocationConfigCount: allLocCount,
      };
    });

    const safeNodes = enriched.map((node) => ({
      id: node.id,
      name: node.name,
      code: node.code,
      country: node.country,
      countryCode: node.countryCode,
      flagEmoji: node.flagEmoji,
      protocol: node.protocol,
      transportMode: node.transportMode,
      agentReady: node.agentReady,
      status: node.status,
      latencyMs: node.latencyMs,
      activeConfigCount: node.activeConfigCount,
    }));
    return NextResponse.json({ nodes: session.role === "super_admin" ? enriched : safeNodes }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("GET /api/nodes error:", err);
    return NextResponse.json(
      { error: "خطا در دریافت لیست نودها." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json(
      { error: "فقط ادمین ارشد اجازه افزودن نود جدید را دارد." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createNodeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نود نامعتبر است." },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(nodes)
      .values({
        name: parsed.data.name.trim(),
        code: parsed.data.code.trim().toUpperCase(),
        country: parsed.data.country.trim(),
        countryCode: parsed.data.countryCode.trim().toUpperCase(),
        flagEmoji: parsed.data.flagEmoji,
        host: parsed.data.host.trim(),
        port: parsed.data.port,
        protocol: parsed.data.protocol.trim(),
        sni: parsed.data.sni.trim(),
        transportMode: parsed.data.transportMode,
        xhttpPath: parsed.data.transportMode === "xhttp_tls" ? parsed.data.xhttpPath : "/",
        xrayInboundTag: parsed.data.xrayInboundTag,
        bandwidthCapGb: parsed.data.bandwidthCapGb,
        // A fresh node is offline/unconfigured with zeroed metrics until its
        // Agent enrolls and reports real telemetry. No synthetic values.
        status: "offline",
        engineStatus: "unconfigured",
        cpuPercent: 0,
        ramPercent: 0,
        bandwidthUsedGb: 0,
        latencyMs: 0,
        activeUsers: 0,
        lastCheckedAt: new Date(),
      })
      .returning();

    const { agentTokenHash: _agentTokenHash, ...safeCreated } = created;
    return NextResponse.json({ node: safeCreated }, { status: 201 });
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e?.code === "23505") {
      return NextResponse.json(
        { error: "کد نود (مثلاً DE-FRA-2) تکراری است." },
        { status: 409 }
      );
    }
    console.error("POST /api/nodes error:", err);
    return NextResponse.json({ error: "خطا در ثبت نود." }, { status: 500 });
  }
}
