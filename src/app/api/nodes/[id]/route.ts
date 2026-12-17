import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { nodes } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { mutationGuard } from "@/lib/security";

const updateNodeSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  host: z.string().min(3).max(160).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  protocol: z.string().min(2).max(60).optional(),
  sni: z.string().min(2).max(120).optional(),
  transportMode: z.enum(["reality", "xhttp_tls"]).optional(),
  xhttpPath: z.string().max(120).optional(),
  xrayInboundTag: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/).optional(),
  status: z.enum(["online", "degraded", "offline"]).optional(),
  bandwidthCapGb: z.number().min(100).max(1000000).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  const { id } = await context.params;
  const nodeId = Number(id);
  if (!Number.isInteger(nodeId) || nodeId < 1 || nodeId > 2147483647) {
    return NextResponse.json({ error: "شناسه نامعتبر." }, { status: 400 });
  }
  try {
    const body = await req.json();
    const parsed = updateNodeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "اطلاعات نامعتبر." }, { status: 400 });
    }
    const result = await db.transaction(async (tx) => {
      const [node] = await tx.select().from(nodes).where(eq(nodes.id, nodeId)).for("update");
      if (!node) return { status: "missing" as const };
      const { name, bandwidthCapGb, ...connection } = parsed.data;
      if (node.agentTokenHash && Object.entries(connection).some(([field, value]) => node[field as keyof typeof node] !== value)) {
        return { status: "managed" as const };
      }
      const [updated] = await tx.update(nodes).set({ ...parsed.data, name: name ?? node.name, bandwidthCapGb: bandwidthCapGb ?? node.bandwidthCapGb })
        .where(eq(nodes.id, nodeId)).returning();
      return { status: "ok" as const, updated };
    });
    if (result.status === "missing") return NextResponse.json({ error: "نود یافت نشد." }, { status: 404 });
    if (result.status === "managed") return NextResponse.json({ error: "تغییر اطلاعات اتصال نود ثبت‌شده مجاز نیست. برای مقصد جدید، نود جداگانه بسازید." }, { status: 409 });
    const { updated } = result;
    const { agentTokenHash: _agentTokenHash, ...safeUpdated } = updated;
    return NextResponse.json({ node: safeUpdated });
  } catch (err) {
    console.error("PATCH /api/nodes/[id] error:", err);
    return NextResponse.json({ error: "خطا در ویرایش نود." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  const { id } = await context.params;
  const nodeId = Number(id);
  if (!Number.isInteger(nodeId) || nodeId < 1 || nodeId > 2147483647) {
    return NextResponse.json({ error: "شناسه نامعتبر." }, { status: 400 });
  }
  try {
    await db.delete(nodes).where(eq(nodes.id, nodeId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const info = err as { code?: string; cause?: { code?: string } };
    if (info.code === "23503" || info.cause?.code === "23503") return NextResponse.json({ error: "این نود سابقهٔ عملیات کانفیگ دارد؛ حذف مستقیم مجاز نیست." }, { status: 409 });
    console.error("Node delete failed");
    return NextResponse.json({ error: "خطا در حذف نود." }, { status: 500 });
  }
}
