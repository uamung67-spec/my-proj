import { eq } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers } from "@/db/schema";
import { audit } from "@/lib/audit";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { verifyTotp } from "@/lib/auth/totp";
import { countEvents, fail, handleError, readJson, recordEvent } from "@/lib/http";
import { clientIp, isSameOrigin } from "@/lib/request";

export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return fail("درخواست از مبدأ نامعتبر.", 403);
    const body = await readJson(request);
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 160);
    const password = String(body.password ?? "").slice(0, 200);
    const code = String(body.code ?? "").trim();
    const ip = clientIp(request);
    const ipBucket = `login:ip:${ip}`;
    const emailBucket = `login:email:${email}`;

    if ((await countEvents(emailBucket, 900)) >= 5 || (await countEvents(ipBucket, 900)) >= 20) {
      return fail("تلاش‌های ناموفق زیاد بود. ۱۵ دقیقه دیگر دوباره امتحان کنید.", 429);
    }
    const reject = async (message: string) => {
      await recordEvent(ipBucket);
      await recordEvent(emailBucket);
      await audit(null, "ورود ناموفق", "حساب", "", email, ip);
      return fail(message, 401);
    };

    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1);
    // Hash even for unknown emails so response timing does not reveal accounts.
    const valid = user ? await verifyPassword(password, user.passwordHash) : (await hashPassword(password), false);
    if (!user || !valid) return reject("ایمیل یا رمز عبور نادرست است.");
    if (user.totpEnabled && user.totpSecret) {
      if (!code) return Response.json({ requiresCode: true });
      if (!verifyTotp(user.totpSecret, code)) return reject("کد دومرحله‌ای نادرست است.");
    }
    await createSession(user.id, request);
    await audit(user, "ورود به پنل", "حساب", user.id, "", ip);
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
