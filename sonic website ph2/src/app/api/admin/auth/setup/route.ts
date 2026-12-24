import { sql } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers } from "@/db/schema";
import { audit } from "@/lib/audit";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { createSession, hasAnyAdmin } from "@/lib/auth/session";
import { fail, handleError, HttpError, readJson } from "@/lib/http";
import { clientIp, isSameOrigin } from "@/lib/request";

/** Creates the single owner account. Only works while no admin exists. */
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return fail("درخواست از مبدأ نامعتبر.", 403);
    if (await hasAnyAdmin()) throw new HttpError(409, "حساب مالک قبلاً ساخته شده است.");
    const body = await readJson(request);
    const token = process.env.ADMIN_SETUP_TOKEN;
    if (token && body.token !== token) throw new HttpError(403, "کد راه‌اندازی نادرست است.");

    const name = String(body.name ?? "").trim().slice(0, 80);
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 160);
    const password = String(body.password ?? "");
    if (name.length < 2) throw new HttpError(422, "نام را وارد کنید.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(422, "ایمیل معتبر نیست.");
    const problem = passwordProblem(password);
    if (problem) throw new HttpError(422, problem);

    const passwordHash = await hashPassword(password);
    const user = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(727275)`);
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(adminUsers);
      if (count > 0) throw new HttpError(409, "حساب مالک قبلاً ساخته شده است.");
      const [row] = await tx.insert(adminUsers).values({ name, email, passwordHash, role: "owner" }).returning();
      return row;
    });
    await createSession(user.id, request);
    await audit(user, "ساخت حساب مالک", "حساب", user.id, email, clientIp(request));
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
