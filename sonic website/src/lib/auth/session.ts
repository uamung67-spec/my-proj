import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { adminSessions, adminUsers, type Role } from "@/db/schema";
import { clientIp, isHttps } from "@/lib/request";

export const SESSION_COOKIE = "sonic_session";
export const PREVIEW_COOKIE = "sonic_preview";
const SESSION_DAYS = 7;

export type Admin = {
  id: number;
  sessionId: number;
  email: string;
  name: string;
  role: Role;
  totpEnabled: boolean;
};

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Over HTTPS the cookie is Partitioned + SameSite=None so the panel also works inside embedded previews.
 *  CSRF is blocked separately by Sec-Fetch-Site / Origin checks on every mutating API route. */
export function cookieOptions(request: Request, maxAge: number) {
  const https = isHttps(request);
  return {
    httpOnly: true,
    path: "/",
    maxAge,
    secure: https,
    sameSite: https ? ("none" as const) : ("lax" as const),
    partitioned: https,
  };
}

export const getCurrentAdmin = cache(async (): Promise<Admin | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({
      id: adminUsers.id,
      sessionId: adminSessions.id,
      email: adminUsers.email,
      name: adminUsers.name,
      role: adminUsers.role,
      totpEnabled: adminUsers.totpEnabled,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminSessions.userId, adminUsers.id))
    .where(and(eq(adminSessions.tokenHash, hashToken(token)), gt(adminSessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
});

export async function createSession(userId: number, request: Request) {
  const token = randomBytes(32).toString("base64url");
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
  await db.insert(adminSessions).values({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    ip: clientIp(request),
    userAgent: (request.headers.get("user-agent") ?? "").slice(0, 300),
  });
  await db.update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, userId));
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(request, SESSION_DAYS * 86_400));
}

export async function destroySession(request: Request) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token)));
  jar.set(SESSION_COOKIE, "", cookieOptions(request, 0));
  jar.set(PREVIEW_COOKIE, "", cookieOptions(request, 0));
}

export async function hasAnyAdmin() {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(adminUsers);
  return count > 0;
}

/** Use inside admin pages and layouts. */
export async function requireAdmin() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect((await hasAnyAdmin()) ? "/admin/login" : "/admin/setup");
  return admin;
}
