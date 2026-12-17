import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { resellers, securityAuditEvents, sessions, users } from "@/db/schema";
import { getSession, hashPassword, verifyPassword } from "@/lib/auth";
import { mutationGuard, rateLimit } from "@/lib/security";

const headers = { "Cache-Control": "private, no-store", "Pragma": "no-cache" };
const schema = z.object({ currentPassword: z.string().min(1).max(128) }).strict();

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401, headers });
  if (session.role !== "super_admin") return NextResponse.json({ error: "فقط ادمین ارشد می‌تواند رمز فروشنده را بازنشانی کند." }, { status: 403, headers });
  const limit = rateLimit(`reseller-reset:${session.userId}`, 8, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "تعداد درخواست‌های بازنشانی زیاد است." }, { status: 429, headers: { ...headers, "Retry-After": String(limit.retryAfterSeconds) } });
  const { id } = await context.params;
  const resellerId = Number(id);
  if (!/^\d+$/.test(id) || resellerId < 1 || resellerId > 2147483647) return NextResponse.json({ error: "شناسهٔ فروشنده نامعتبر است." }, { status: 400, headers });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "رمز فعلی ادمین را وارد کنید." }, { status: 400, headers });
  try {
    const [admin] = await db.select({ hash: users.passwordHash }).from(users).where(and(eq(users.id, session.userId), eq(users.role, "super_admin"), eq(users.isActive, true)));
    if (!admin || !verifyPassword(parsed.data.currentPassword, admin.hash)) {
      return NextResponse.json({ error: "رمز فعلی ادمین نادرست است." }, { status: 401, headers });
    }
    const temporaryPassword = `S2-${randomBytes(24).toString("base64url")}`;
    const passwordHash = hashPassword(temporaryPassword);
    const result = await db.transaction(async (tx) => {
      const [confirmed] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, session.userId), eq(users.role, "super_admin"), eq(users.isActive, true),
        eq(users.passwordHash, admin.hash), eq(users.mustChangePassword, false),
      )).for("share");
      if (!confirmed) return { status: "recheck" as const };
      const [tenant] = await tx.select({ userId: resellers.userId }).from(resellers).where(and(eq(resellers.id, resellerId), eq(resellers.isAdminOwned, false)));
      if (!tenant || tenant.userId === session.userId) return { status: "not_found" as const };
      const [seller] = await tx.update(users).set({ passwordHash, passwordChangedAt: new Date(), mustChangePassword: true })
        .where(and(eq(users.id, tenant.userId), eq(users.role, "reseller"))).returning({ id: users.id, username: users.username });
      if (!seller) return { status: "not_found" as const };
      await tx.delete(sessions).where(eq(sessions.userId, seller.id));
      await tx.insert(securityAuditEvents).values({
        action: "reseller_password_reset", actorUserId: session.userId, affectedUserId: seller.id, resellerId,
      });
      return { status: "ok" as const, username: seller.username };
    });
    if (result.status === "recheck") return NextResponse.json({ error: "دوباره وارد حساب ادمین شوید." }, { status: 401, headers });
    if (result.status === "not_found") return NextResponse.json({ error: "حساب فروشندهٔ قابل بازنشانی یافت نشد." }, { status: 404, headers });
    return NextResponse.json({ ok: true, username: result.username, temporaryPassword, mustChangePassword: true }, { headers });
  } catch {
    return NextResponse.json({ error: "بازنشانی رمز ممکن نشد." }, { status: 500, headers });
  }
}
