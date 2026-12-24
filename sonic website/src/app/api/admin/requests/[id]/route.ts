import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contactSubmissions, type RequestStatus } from "@/db/schema";
import { audit } from "@/lib/audit";
import { HttpError, parseId, readJson, withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";
import { removeFile } from "@/lib/storage";

type Params = { id: string };
const STATUSES: RequestStatus[] = ["new", "in_review", "replied", "archived"];

export const PATCH = withAdmin<Params>(async (request, { admin, params }) => {
  const id = parseId(params.id);
  const body = await readJson(request);
  const status = STATUSES.find((s) => s === body.status);
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 4000) : undefined;
  const [row] = await db
    .update(contactSubmissions)
    .set({ ...(status ? { status } : {}), ...(notes !== undefined ? { notes } : {}), updatedAt: new Date() })
    .where(eq(contactSubmissions.id, id))
    .returning();
  if (!row) throw new HttpError(404, "درخواست یافت نشد.");
  await audit(admin, "به‌روزرسانی درخواست", "درخواست تماس", id, status ?? "یادداشت", clientIp(request));
  return Response.json({ item: row });
});

export const DELETE = withAdmin<Params>(async (request, { admin, params }) => {
  const id = parseId(params.id);
  const [row] = await db.delete(contactSubmissions).where(eq(contactSubmissions.id, id)).returning();
  if (!row) throw new HttpError(404, "درخواست یافت نشد.");
  if (row.attachmentFile) await removeFile("private", row.attachmentFile);
  await audit(admin, "حذف درخواست", "درخواست تماس", id, row.name, clientIp(request));
  return Response.json({ ok: true });
});
