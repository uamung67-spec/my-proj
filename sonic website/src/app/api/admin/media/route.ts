import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mediaAssets } from "@/db/schema";
import { audit } from "@/lib/audit";
import { readDocument } from "@/lib/cms/store";
import { HttpError, withAdmin } from "@/lib/http";
import { processUpload } from "@/lib/media";
import { clientIp } from "@/lib/request";

export const GET = withAdmin(async (request) => {
  const kind = new URL(request.url).searchParams.get("kind");
  const rows =
    kind === "image" || kind === "video" || kind === "model"
      ? await db.select().from(mediaAssets).where(eq(mediaAssets.kind, kind)).orderBy(desc(mediaAssets.id))
      : await db.select().from(mediaAssets).orderBy(desc(mediaAssets.id));
  return Response.json({ items: rows });
});

export const POST = withAdmin(async (request, { admin }) => {
  const form = await request.formData().catch(() => {
    throw new HttpError(400, "فرم آپلود معتبر نیست.");
  });
  const files = form.getAll("file").filter((f): f is File => f instanceof File);
  if (!files.length) throw new HttpError(400, "فایلی انتخاب نشده است.");
  if (files.length > 12) throw new HttpError(400, "حداکثر ۱۲ فایل در هر بار.");
  const general = (await readDocument("general")).published;
  const options = { maxWidth: Number(general.imageMaxWidth) || 2400, quality: Number(general.imageQuality) || 82 };
  const items = [];
  for (const file of files) {
    const processed = await processUpload(file, options);
    const alt = String(form.get("alt") ?? "").slice(0, 200);
    const [row] = await db.insert(mediaAssets).values({ ...processed, alt }).returning();
    items.push(row);
    await audit(admin, "آپلود فایل", "رسانه", row.id, row.originalName, clientIp(request));
  }
  return Response.json({ items }, { status: 201 });
});
