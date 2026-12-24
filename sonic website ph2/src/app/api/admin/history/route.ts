import { eq } from "drizzle-orm";
import { db } from "@/db";
import { revisions } from "@/db/schema";
import { isDocumentKey } from "@/lib/cms/documents";
import { isResourceKey } from "@/lib/cms/resources";
import { restoreRow, writeDocument } from "@/lib/cms/store";
import { HttpError, readJson, withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";

export const POST = withAdmin(async (request, { admin }) => {
  const body = await readJson(request);
  const [revision] = await db.select().from(revisions).where(eq(revisions.id, Number(body.revisionId) || 0));
  if (!revision) throw new HttpError(404, "نسخه یافت نشد.");
  if (revision.entity === "document" && isDocumentKey(revision.entityKey)) {
    await writeDocument(admin, revision.entityKey, revision.snapshot, "publish", clientIp(request));
  } else if (isResourceKey(revision.entity)) {
    await restoreRow(admin, revision.entity, revision.snapshot, clientIp(request));
  } else {
    throw new HttpError(400, "این نسخه قابل بازگردانی نیست.");
  }
  return Response.json({ ok: true });
});
