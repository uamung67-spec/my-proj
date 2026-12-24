import { desc } from "drizzle-orm";
import { RequestsManager } from "@/components/admin/RequestsManager";
import { db } from "@/db";
import { contactSubmissions } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "درخواست‌ها" };

export default async function RequestsPage() {
  await requireAdmin();
  const rows = await db
    .select({
      id: contactSubmissions.id,
      name: contactSubmissions.name,
      contact: contactSubmissions.contact,
      projectType: contactSubmissions.projectType,
      message: contactSubmissions.message,
      attachmentName: contactSubmissions.attachmentName,
      attachmentSize: contactSubmissions.attachmentSize,
      status: contactSubmissions.status,
      notes: contactSubmissions.notes,
      createdAt: contactSubmissions.createdAt,
    })
    .from(contactSubmissions)
    .orderBy(desc(contactSubmissions.id))
    .limit(500);
  return <RequestsManager items={rows} />;
}
