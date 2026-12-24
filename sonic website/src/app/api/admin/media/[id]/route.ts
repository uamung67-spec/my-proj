import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mediaAssets } from "@/db/schema";
import { audit } from "@/lib/audit";
import { readDocument } from "@/lib/cms/store";
import { HttpError, parseId, readJson, withAdmin } from "@/lib/http";
import { deleteAssetFiles, processUpload } from "@/lib/media";
import { clientIp } from "@/lib/request";

type Params = { id: string };

async function findAsset(value: string) {
  const [asset] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, parseId(value)));
  if (!asset) throw new HttpError(404, "فایل یافت نشد.");
  return asset;
}

export const PATCH = withAdmin<Params>(async (request, { admin, params }) => {
  const asset = await findAsset(params.id);
  const body = await readJson(request);
  const [row] = await db
    .update(mediaAssets)
    .set({ alt: String(body.alt ?? "").slice(0, 200), updatedAt: new Date() })
    .where(eq(mediaAssets.id, asset.id))
    .returning();
  await audit(admin, "ویرایش متن جایگزین", "رسانه", asset.id, row.alt, clientIp(request));
  return Response.json({ item: row });
});

/** Replaces the file but keeps the id, so every place that uses it updates automatically. */
export const POST = withAdmin<Params>(async (request, { admin, params }) => {
  const asset = await findAsset(params.id);
  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) throw new HttpError(400, "فایلی انتخاب نشده است.");
  const general = (await readDocument("general")).published;
  const processed = await processUpload(file, {
    maxWidth: Number(general.imageMaxWidth) || 2400,
    quality: Number(general.imageQuality) || 82,
  });
  if (processed.kind !== asset.kind) {
    await deleteAssetFiles(processed);
    throw new HttpError(422, "فایل جایگزین باید از همان نوع باشد.");
  }
  const [row] = await db.update(mediaAssets).set({ ...processed, updatedAt: new Date() }).where(eq(mediaAssets.id, asset.id)).returning();
  await deleteAssetFiles(asset);
  await audit(admin, "جایگزینی فایل", "رسانه", asset.id, row.originalName, clientIp(request));
  return Response.json({ item: row });
});

export const DELETE = withAdmin<Params>(async (request, { admin, params }) => {
  const asset = await findAsset(params.id);
  await db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id));
  await deleteAssetFiles(asset);
  await audit(admin, "حذف فایل", "رسانه", asset.id, asset.originalName, clientIp(request));
  return Response.json({ ok: true });
});
