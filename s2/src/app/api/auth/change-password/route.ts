import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { CredentialsChangedError, createSession, getSession, hashPassword, SESSION_COOKIE_NAME, verifyPassword } from "@/lib/auth";
import { getRequestIp, mutationGuard, passwordSchema, rateLimit } from "@/lib/security";

const schema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
const headers = { "Cache-Control": "private, no-store" };

export async function POST(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession({ allowPasswordChange: true });
  const raw = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!session || !raw) return NextResponse.json({ error: "نشست معتبر نیست." }, { status: 401, headers });
  const limit = rateLimit(`password-change:${session.userId}`, 10, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "تعداد تلاش‌ها زیاد است." }, { status: 429, headers: { ...headers, "Retry-After": String(limit.retryAfterSeconds) } });
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "رمز جدید معتبر نیست." }, { status: 400, headers });
    const [user] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, session.userId));
    if (!user || !verifyPassword(parsed.data.currentPassword, user.hash)) return NextResponse.json({ error: "رمز فعلی نادرست است." }, { status: 400, headers });
    if (parsed.data.currentPassword === parsed.data.newPassword) return NextResponse.json({ error: "رمز جدید باید متفاوت باشد." }, { status: 400, headers });
    const newHash = hashPassword(parsed.data.newPassword);
    await db.transaction(async (tx) => {
      const [locked] = await tx.select({ hash: users.passwordHash, active: users.isActive }).from(users).where(eq(users.id, session.userId)).for("update");
      const [valid] = await tx.select({ id: sessions.id }).from(sessions).where(and(
        eq(sessions.userId, session.userId), eq(sessions.id, createHash("sha256").update(raw).digest("hex")), gt(sessions.expiresAt, new Date()),
      ));
      if (!locked?.active || locked.hash !== user.hash || !valid) throw new CredentialsChangedError();
      await tx.update(users).set({ passwordHash: newHash, mustChangePassword: false, passwordChangedAt: new Date() }).where(eq(users.id, session.userId));
      await tx.delete(sessions).where(eq(sessions.userId, session.userId));
    });
    const { rawToken, expiresAt } = await createSession({
      userId: session.userId, expectedPasswordHash: newHash, ipAddress: getRequestIp(req), userAgent: req.headers.get("user-agent") || "",
    });
    const res = NextResponse.json({ ok: true, message: "رمز عبور تغییر کرد و نشست‌های قبلی باطل شدند." }, { headers });
    res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
    });
    return res;
  } catch (error) {
    if (error instanceof CredentialsChangedError) return NextResponse.json({ error: "نشست یا رمز عبور تغییر کرده است. دوباره وارد شوید." }, { status: 401, headers });
    return NextResponse.json({ error: "خطا در تغییر رمز." }, { status: 500, headers });
  }
}
