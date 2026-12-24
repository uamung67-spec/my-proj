import { desc } from "drizzle-orm";
import { HistoryView } from "@/components/admin/HistoryView";
import { db } from "@/db";
import { auditLogs, revisions } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "تاریخچه" };

export default async function HistoryPage() {
  await requireAdmin();
  const [versions, logs] = await Promise.all([
    db.select().from(revisions).orderBy(desc(revisions.id)).limit(60),
    db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(200),
  ]);
  return <HistoryView revisions={versions} logs={logs} />;
}
