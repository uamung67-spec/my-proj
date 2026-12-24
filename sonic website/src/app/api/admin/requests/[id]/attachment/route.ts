import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contactSubmissions } from "@/db/schema";
import { HttpError, parseId, withAdmin } from "@/lib/http";
import { storagePath } from "@/lib/storage";

export const GET = withAdmin<{ id: string }>(async (_request, { params }) => {
  const [row] = await db.select().from(contactSubmissions).where(eq(contactSubmissions.id, parseId(params.id)));
  if (!row?.attachmentFile) throw new HttpError(404, "پیوستی وجود ندارد.");
  const data = await readFile(storagePath("private", row.attachmentFile)).catch(() => {
    throw new HttpError(404, "فایل پیوست یافت نشد.");
  });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.attachmentName ?? "attachment")}`,
      "Cache-Control": "private, no-store",
    },
  });
});
