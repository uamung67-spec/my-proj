import { and, eq, ne, sql } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import { adminSessions, adminUsers } from "@/db/schema";
import { audit } from "@/lib/audit";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "@/lib/auth/totp";
import { HttpError, readJson, withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";

export const POST = withAdmin(async (request, { admin }) => {
  const body = await readJson(request);
  const ip = clientIp(request);
  const [me] = await db.select().from(adminUsers).where(eq(adminUsers.id, admin.id));
  const log = (action: string, summary = "") => audit(admin, action, "امنیت", admin.id, summary, ip);
  const requirePassword = async (value: unknown) => {
    if (!(await verifyPassword(String(value ?? ""), me.passwordHash))) throw new HttpError(422, "رمز عبور فعلی نادرست است.");
  };
  const ownerOnly = () => {
    if (admin.role !== "owner") throw new HttpError(403, "فقط مالک می‌تواند کاربران را مدیریت کند.");
  };

  switch (body.action) {
    case "password": {
      await requirePassword(body.currentPassword);
      const next = String(body.newPassword ?? "");
      const problem = passwordProblem(next);
      if (problem) throw new HttpError(422, problem);
      await db.update(adminUsers).set({ passwordHash: await hashPassword(next) }).where(eq(adminUsers.id, admin.id));
      await db.delete(adminSessions).where(and(eq(adminSessions.userId, admin.id), ne(adminSessions.id, admin.sessionId)));
      await log("تغییر رمز عبور");
      return Response.json({ ok: true });
    }
    case "totp-start": {
      const secret = generateTotpSecret();
      await db.update(adminUsers).set({ totpPending: secret }).where(eq(adminUsers.id, admin.id));
      const url = otpauthUrl(secret, me.email);
      return Response.json({ secret, qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }) });
    }
    case "totp-enable": {
      if (!me.totpPending || !verifyTotp(me.totpPending, String(body.code ?? ""))) throw new HttpError(422, "کد تأیید نادرست است.");
      await db.update(adminUsers).set({ totpSecret: me.totpPending, totpPending: null, totpEnabled: true }).where(eq(adminUsers.id, admin.id));
      await log("فعال‌سازی ورود دومرحله‌ای");
      return Response.json({ ok: true });
    }
    case "totp-disable": {
      await requirePassword(body.password);
      if (!me.totpSecret || !verifyTotp(me.totpSecret, String(body.code ?? ""))) throw new HttpError(422, "کد دومرحله‌ای نادرست است.");
      await db.update(adminUsers).set({ totpSecret: null, totpEnabled: false }).where(eq(adminUsers.id, admin.id));
      await log("غیرفعال‌سازی ورود دومرحله‌ای");
      return Response.json({ ok: true });
    }
    case "revoke-session": {
      const sessionId = Number(body.sessionId);
      await db.delete(adminSessions).where(and(eq(adminSessions.id, sessionId), eq(adminSessions.userId, admin.id)));
      await log("پایان دادن به نشست");
      return Response.json({ ok: true });
    }
    case "create-user": {
      ownerOnly();
      const name = String(body.name ?? "").trim().slice(0, 80);
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");
      if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(422, "نام و ایمیل معتبر وارد کنید.");
      const problem = passwordProblem(password);
      if (problem) throw new HttpError(422, problem);
      const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(adminUsers).where(eq(adminUsers.email, email));
      if (count) throw new HttpError(422, "این ایمیل قبلاً ثبت شده است.");
      const role = body.role === "owner" ? "owner" : "editor";
      await db.insert(adminUsers).values({ name, email, role, passwordHash: await hashPassword(password) });
      await log("افزودن کاربر", `${email} (${role})`);
      return Response.json({ ok: true });
    }
    case "delete-user": {
      ownerOnly();
      const userId = Number(body.userId);
      if (userId === admin.id) throw new HttpError(422, "نمی‌توانید حساب خودتان را حذف کنید.");
      await db.delete(adminUsers).where(eq(adminUsers.id, userId));
      await log("حذف کاربر", String(userId));
      return Response.json({ ok: true });
    }
    default:
      throw new HttpError(400, "عملیات ناشناخته.");
  }
});
