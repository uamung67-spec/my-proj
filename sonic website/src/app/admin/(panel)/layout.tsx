import { eq, sql } from "drizzle-orm";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { db } from "@/db";
import { contactSubmissions } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contactSubmissions)
    .where(eq(contactSubmissions.status, "new"));
  return (
    <AdminShell user={{ name: admin.name, role: admin.role }} newRequests={count}>
      {children}
    </AdminShell>
  );
}
