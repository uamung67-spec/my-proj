import { and, asc, desc, eq, gt } from "drizzle-orm";
import { SecurityPanel } from "@/components/admin/SecurityPanel";
import { db } from "@/db";
import { adminSessions, adminUsers } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "امنیت" };

export default async function SecurityPage() {
  const admin = await requireAdmin();
  const sessions = await db
    .select({ id: adminSessions.id, ip: adminSessions.ip, userAgent: adminSessions.userAgent, createdAt: adminSessions.createdAt })
    .from(adminSessions)
    .where(and(eq(adminSessions.userId, admin.id), gt(adminSessions.expiresAt, new Date())))
    .orderBy(desc(adminSessions.id));
  const users =
    admin.role === "owner"
      ? await db
          .select({ id: adminUsers.id, name: adminUsers.name, email: adminUsers.email, role: adminUsers.role, lastLoginAt: adminUsers.lastLoginAt })
          .from(adminUsers)
          .orderBy(asc(adminUsers.id))
      : null;
  return (
    <SecurityPanel
      me={{ name: admin.name, email: admin.email, role: admin.role, totpEnabled: admin.totpEnabled }}
      sessions={sessions.map((s) => ({ ...s, current: s.id === admin.sessionId }))}
      users={users?.map((u) => ({ ...u, self: u.id === admin.id })) ?? null}
    />
  );
}
