import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users, resellers } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import {
  verifyPassword,
  dummyVerifyPassword,
  createSession,
  CredentialsChangedError,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto-box";
import { verifyTotp, verifyAndConsumeRecoveryCode } from "@/lib/totp";
import { mutationGuard, rateLimit, getRequestIp } from "@/lib/security";

const loginSchema = z.object({
  identifier: z.string().min(1).max(120),
  password: z.string().min(1).max(128),
  totpCode: z.string().max(20).optional(),
  recoveryCode: z.string().max(40).optional(),
});

export async function POST(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  try {
    const parsed = loginSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "اطلاعات ورود نامعتبر است." }, { status: 400 });
    }
    const id = parsed.data.identifier.trim().toLowerCase();
    const ip = getRequestIp(req);
    const limit = rateLimit(`login:ip:${ip}`, 20, 60_000);
    const accountLimit = rateLimit(`login:account:${id}`, 10, 15 * 60_000);
    if (!limit.allowed || !accountLimit.allowed) {
      const retry = Math.max(limit.retryAfterSeconds, accountLimit.retryAfterSeconds);
      return NextResponse.json(
        { error: `تلاش‌های بیش از حد مجاز. ${retry} ثانیه دیگر تلاش کنید.` },
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }

    const [user] = await db.select().from(users).where(or(eq(users.email, id), eq(users.username, id))).limit(1);
    const passwordOk = user
      ? verifyPassword(parsed.data.password, user.passwordHash)
      : (await dummyVerifyPassword(parsed.data.password), false);
    if (!user || !user.isActive || !passwordOk) {
      return NextResponse.json({ error: "نام کاربری یا رمز عبور نادرست است." }, { status: 401 });
    }

    if (user.totpEnabled) {
      if (!user.totpSecretEnc) {
        return NextResponse.json(
          { error: "پیکربندی 2FA ناقص است. با ادمین سیستم تماس بگیرید." },
          { status: 500 }
        );
      }
      let authenticated = false;
      let lastStep: number | null = null;
      let remainingRecovery = user.recoveryCodesHash;
      if (parsed.data.totpCode) {
        const result = verifyTotp(decryptSecret(user.totpSecretEnc), parsed.data.totpCode, user.totpLastStep);
        authenticated = result.valid;
        lastStep = result.step;
      } else if (parsed.data.recoveryCode) {
        const result = verifyAndConsumeRecoveryCode(user.recoveryCodesHash, parsed.data.recoveryCode);
        authenticated = result.valid;
        remainingRecovery = result.remainingJson;
      } else {
        return NextResponse.json(
          { requires2fa: true, error: "کد Authenticator یا کد بازیابی را وارد کنید." },
          { status: 401 }
        );
      }
      if (!authenticated) {
        return NextResponse.json(
          { requires2fa: true, error: "کد تایید نامعتبر یا قبلاً استفاده‌شده است." },
          { status: 401 }
        );
      }
      await db.update(users).set({
        totpLastStep: lastStep ?? user.totpLastStep,
        recoveryCodesHash: remainingRecovery,
      }).where(and(eq(users.id, user.id), eq(users.passwordHash, user.passwordHash)));
    }

    const { rawToken, expiresAt } = await createSession({
      userId: user.id,
      expectedPasswordHash: user.passwordHash,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || "",
      revokeExisting: true,
    });
    const [reseller] = await db.select({ id: resellers.id }).from(resellers).where(eq(resellers.userId, user.id)).limit(1);
    const resellerId: number | null = reseller?.id ?? null;
    const res = NextResponse.json({
      mustChangePassword: user.mustChangePassword,
      user: {
        userId: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        resellerId,
        totpEnabled: user.totpEnabled,
        mustChangePassword: user.mustChangePassword,
      },
    });
    res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return res;
  } catch (error) {
    if (error instanceof CredentialsChangedError) return NextResponse.json({ error: "اعتبار ورود تغییر کرده است. دوباره وارد شوید." }, { status: 401 });
    console.error("Login failed");
    return NextResponse.json({ error: "خطای سرور هنگام ورود." }, { status: 500 });
  }
}
