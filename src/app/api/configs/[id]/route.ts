import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientConfigs } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { mutationGuard } from "@/lib/security";

const headers = { "Cache-Control": "private, no-store" };
const schema = z.object({ priceToman: z.number().int().min(0).max(50000000) }).strict();

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401, headers });
  if (session.role === "reseller" && !session.resellerId) return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403, headers });
  const { id } = await context.params;
  const configId = Number(id);
  if (!/^\d+$/.test(id) || configId <= 0 || configId > 2147483647) return NextResponse.json({ error: "شناسه نامعتبر." }, { status: 400, headers });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "فقط قیمت معتبر قابل ویرایش است؛ مصرف از Agent دریافت می‌شود." }, { status: 400, headers });
  const [updated] = await db.update(clientConfigs).set(parsed.data).where(and(
    eq(clientConfigs.id, configId), eq(clientConfigs.status, "active"),
    session.role === "reseller" ? eq(clientConfigs.resellerId, session.resellerId!) : undefined,
  )).returning();
  if (!updated) return NextResponse.json({ error: "کانفیگ فعال یافت نشد." }, { status: 404, headers });
  return NextResponse.json({ config: updated }, { headers });
}
