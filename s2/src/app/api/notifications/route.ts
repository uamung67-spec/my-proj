import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { desc, eq, and } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { mutationGuard } from "@/lib/security";

function ownership(session: { role: string; resellerId: number | null }) {
  return session.role === "reseller" && session.resellerId
    ? eq(notifications.resellerId, session.resellerId)
    : undefined;
}

export async function GET() {
  const session = await getSession();
  if (!session || (session.role === "reseller" && !session.resellerId)) return NextResponse.json({ notifications: [] });
  const where = ownership(session);
  const rows = await db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(20);
  return NextResponse.json({ notifications: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (session.role === "reseller" && !session.resellerId) return NextResponse.json({ error: "حساب فروشنده متصل نیست." }, { status: 403 });
  const parsed = z.union([z.object({ markAllRead: z.literal(true) }), z.object({ id: z.number().int().positive() })]).safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر." }, { status: 400 });
  const where = ownership(session);
  if ("markAllRead" in parsed.data) {
    await db.update(notifications).set({ isRead: true }).where(where);
  } else {
    await db.update(notifications).set({ isRead: true }).where(and(eq(notifications.id, parsed.data.id), where));
  }
  return NextResponse.json({ ok: true });
}
