import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { db } from "@/db";
import { users, sessions } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession, verifyPassword, createSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { encryptSecret, decryptSecret } from "@/lib/crypto-box";
import { generateBase32Secret, buildOtpAuthUrl, generateRecoveryCodes, hashRecoveryCodes, verifyTotp } from "@/lib/totp";
import { mutationGuard, rateLimit, getRequestIp } from "@/lib/security";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup") }),
  z.object({ action: z.literal("enable"), code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal("disable"), password: z.string().min(1), code: z.string().min(6).max(40) }),
]);

async function status(userId: number) {
  const [user] = await db.select({ totpEnabled: users.totpEnabled, totpSecretEnc: users.totpSecretEnc, recoveryCodesHash: users.recoveryCodesHash }).from(users).where(eq(users.id, userId)).limit(1);
  let remaining = 0;
  try { remaining = (JSON.parse(user?.recoveryCodesHash || "[]") as string[]).length; } catch { remaining = 0; }
  return { enabled: user?.totpEnabled ?? false, pendingSetup: Boolean(user?.totpSecretEnc) && !user?.totpEnabled, recoveryCodesRemaining: remaining };
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  return NextResponse.json(await status(session.userId), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (!rateLimit(`2fa:${session.userId}`, 10, 60_000).allowed) {
    return NextResponse.json({ error: "تعداد درخواست‌ها زیاد است." }, { status: 429 });
  }
  try {
    const parsed = actionSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "درخواست نامعتبر." }, { status: 400 });
    const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد." }, { status: 404 });
    const data = parsed.data;

    if (data.action === "setup") {
      if (user.totpEnabled) return NextResponse.json({ error: "2FA از قبل فعال است." }, { status: 409 });
      const secret = generateBase32Secret();
      const recoveryCodes = generateRecoveryCodes();
      await db.update(users).set({ totpSecretEnc: encryptSecret(secret), totpSecret: null, totpLastStep: null, recoveryCodesHash: hashRecoveryCodes(recoveryCodes) }).where(eq(users.id, user.id));
      return NextResponse.json({
        secret,
        otpauthUrl: buildOtpAuthUrl({ secret, accountName: user.email, issuer: "SonicPanel" }),
        recoveryCodes,
        message: "این اطلاعات فقط یک‌بار نمایش داده می‌شوند. آن‌ها را در جای امن نگه دارید.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (data.action === "enable") {
      if (user.totpEnabled) return NextResponse.json({ error: "2FA از قبل فعال است." }, { status: 409 });
      if (!user.totpSecretEnc) return NextResponse.json({ error: "ابتدا راه‌اندازی 2FA را انجام دهید." }, { status: 400 });
      const result = verifyTotp(decryptSecret(user.totpSecretEnc), data.code, user.totpLastStep);
      if (!result.valid) return NextResponse.json({ error: "کد نامعتبر است. کد جدید Authenticator را وارد کنید." }, { status: 400 });
      await db.update(users).set({ totpEnabled: true, totpLastStep: result.step }).where(eq(users.id, user.id));
      return NextResponse.json({ ok: true, ...(await status(user.id)) });
    }

    if (!user.totpEnabled || !verifyPassword(data.password, user.passwordHash)) {
      return NextResponse.json({ error: "رمز عبور نادرست است." }, { status: 400 });
    }
    let valid = false;
    if (/^\d{6}$/.test(data.code) && user.totpSecretEnc) {
      valid = verifyTotp(decryptSecret(user.totpSecretEnc), data.code, user.totpLastStep).valid;
    } else if (user.recoveryCodesHash) {
      const hash = crypto.createHash("sha256").update(data.code.trim().toUpperCase()).digest("hex");
      valid = (JSON.parse(user.recoveryCodesHash) as string[]).includes(hash);
    }
    if (!valid) return NextResponse.json({ error: "کد تایید نامعتبر است." }, { status: 400 });
    await db.transaction(async (tx) => {
      await tx.update(users).set({ totpEnabled: false, totpSecretEnc: null, totpSecret: null, totpLastStep: null, recoveryCodesHash: "[]" }).where(eq(users.id, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
    });
    const { rawToken, expiresAt } = await createSession({ userId: user.id, expectedPasswordHash: user.passwordHash, ipAddress: getRequestIp(req), userAgent: req.headers.get("user-agent") || "" });
    const res = NextResponse.json({ ok: true, ...(await status(user.id)) });
    res.cookies.set(SESSION_COOKIE_NAME, rawToken, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
    return res;
  } catch (error) {
    console.error("2FA operation failed");
    return NextResponse.json({ error: "خطا در عملیات 2FA. پیکربندی کلید رمزنگاری را بررسی کنید." }, { status: 500 });
  }
}
