import { NextResponse } from "next/server";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientConfigs, nodes, resellers } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { loadConfigLocations } from "@/lib/config-view";
import { createClientConfigTransactional, QuotaError, readRequestId } from "@/lib/quota-engine";
import { mutationGuard } from "@/lib/security";
import { daysUntil } from "@/lib/utils";

const headers = { "Cache-Control": "private, no-store" };
const id = z.number().int().positive().max(2147483647);
const createConfigSchema = z.object({
  resellerId: id.optional(), nodeId: id.nullable().optional(), allLocations: z.boolean().default(false),
  clientName: z.string().trim().min(2).max(80).refine((s) => !/[\r\n]/.test(s)),
  remark: z.string().trim().max(64).refine((s) => !/[\r\n]/.test(s)).default(""),
  protocol: z.enum(["VLESS", "VLESS Reality", "VLESS XHTTP TLS"]).default("VLESS Reality"),
  allocatedGb: z.number().min(1).max(10000), durationDays: z.number().int().min(1).max(365),
  priceToman: z.number().int().min(0).max(50000000).default(180000), requestId: z.string().optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401, headers });
  if (session.role === "reseller" && !session.resellerId) return NextResponse.json({ configs: [] }, { headers });
  try {
    const rows = await db.select({ config: clientConfigs, nodeName: nodes.name, nodeCode: nodes.code, flag: nodes.flagEmoji,
      resellerName: resellers.name, resellerStatus: resellers.status, ownerIsDirect: resellers.isAdminOwned })
      .from(clientConfigs).innerJoin(resellers, eq(resellers.id, clientConfigs.resellerId))
      .leftJoin(nodes, eq(nodes.id, clientConfigs.nodeId))
      .where(session.role === "reseller" ? eq(clientConfigs.resellerId, session.resellerId!) : undefined)
      .orderBy(desc(clientConfigs.createdAt));
    const locations = await loadConfigLocations(rows.map((r) => r.config.id));
    return NextResponse.json({ configs: rows.map((r) => ({
      ...r.config, resellerName: r.resellerName, resellerStatus: r.resellerStatus, ownerIsDirect: r.ownerIsDirect,
      nodeName: r.config.allLocations ? "همهٔ لوکیشن‌های سازگار" : r.nodeName ?? "نامشخص",
      nodeCode: r.config.allLocations ? "ALL-LOC" : r.nodeCode ?? "—",
      nodeFlag: r.config.allLocations ? "🌐" : r.flag ?? "📍",
      daysLeft: daysUntil(r.config.expiresAt), locations: locations.get(r.config.id) ?? [],
    })) }, { headers });
  } catch {
    return NextResponse.json({ error: "خطا در دریافت لیست کانفیگ‌ها." }, { status: 500, headers });
  }
}

export async function POST(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401, headers });
  try {
    const parsed = createConfigSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "فیلدهای کانفیگ یا پروتکل انتخابی معتبر نیست." }, { status: 400, headers });
    const { remark, requestId, ...data } = parsed.data;
    const result = await createClientConfigTransactional({
      ...data, nodeId: data.allLocations ? null : data.nodeId ?? null, customRemark: remark,
      actorUserId: session.userId, actorRole: session.role, actorResellerId: session.resellerId, actorName: session.displayName,
      requestId: readRequestId(req, requestId),
    });
    return NextResponse.json(result, { status: result.replayed ? 200 : 201, headers });
  } catch (err) {
    if (err instanceof QuotaError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status, headers });
    console.error("Config creation transaction failed");
    return NextResponse.json({ error: "خطا در ساخت کانفیگ. درخواست را با همان شناسه دوباره بفرستید." }, { status: 500, headers });
  }
}
