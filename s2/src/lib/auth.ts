import crypto from "crypto";
import { cookies } from "next/headers";
import { db } from "@/db";
import { sessions, users, resellers } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";

export const SESSION_COOKIE_NAME = "hp_session"; // cookie name changes in Sonic branding stage
const SESSION_TTL_DAYS = 7;
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(32).toString("hex"));

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, originalHash] = stored.split(":");
  if (!salt || !originalHash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHash, "hex");
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

export async function dummyVerifyPassword(password: string): Promise<void> {
  verifyPassword(password, DUMMY_PASSWORD_HASH);
}

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export interface SessionInfo {
  userId: number;
  email: string;
  username: string;
  displayName: string;
  role: "super_admin" | "reseller";
  resellerId: number | null;
  totpEnabled: boolean;
  mustChangePassword: boolean;
}

export class CredentialsChangedError extends Error {}

export async function createSession(params: {
  userId: number;
  ipAddress?: string;
  userAgent?: string;
  revokeExisting?: boolean;
  expectedPasswordHash: string;
}): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    const [account] = await tx.select({ hash: users.passwordHash, active: users.isActive }).from(users)
      .where(eq(users.id, params.userId)).for("update");
    if (!account?.active || account.hash !== params.expectedPasswordHash) throw new CredentialsChangedError();
    if (params.revokeExisting) {
      await tx.delete(sessions).where(eq(sessions.userId, params.userId));
    }
    await tx.insert(sessions).values({
      id: tokenHash,
      userId: params.userId,
      ipAddress: params.ipAddress || "127.0.0.1",
      userAgent: (params.userAgent || "").slice(0, 240),
      expiresAt,
    });
  });

  return { rawToken, expiresAt };
}

export async function deleteSessionByCookie(): Promise<void> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (raw) await db.delete(sessions).where(eq(sessions.id, hashToken(raw)));
}

export async function revokeUserSessions(userId: number): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function getSession(
  options: { allowPasswordChange?: boolean } = {}
): Promise<SessionInfo | null> {
  try {
    const store = await cookies();
    const raw = store.get(SESSION_COOKIE_NAME)?.value;
    if (!raw) return null;
    const rows = await db
      .select({
        userId: users.id,
        email: users.email,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        totpEnabled: users.totpEnabled,
        mustChangePassword: users.mustChangePassword,
        isActive: users.isActive,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.id, hashToken(raw)),
          gt(sessions.expiresAt, new Date())
        )
      )
      .limit(1);

    if (rows.length === 0 || !rows[0].isActive) return null;
    const row = rows[0];
    if (row.mustChangePassword && !options.allowPasswordChange) return null;

    const [reseller] = await db
      .select({ id: resellers.id })
      .from(resellers)
      .where(eq(resellers.userId, row.userId))
      .limit(1);
    const resellerId: number | null = reseller?.id ?? null;

    return {
      userId: row.userId,
      email: row.email,
      username: row.username,
      displayName: row.displayName,
      role: row.role === "super_admin" ? "super_admin" : "reseller",
      resellerId,
      totpEnabled: row.totpEnabled,
      mustChangePassword: row.mustChangePassword,
    };
  } catch {
    return null;
  }
}
