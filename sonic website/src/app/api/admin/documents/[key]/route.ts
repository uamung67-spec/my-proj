import { isDocumentKey } from "@/lib/cms/documents";
import { discardDocumentDraft, readDocument, writeDocument } from "@/lib/cms/store";
import { HttpError, readJson, withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";

type Params = { key: string };

function documentKey(value: string) {
  if (!isDocumentKey(value)) throw new HttpError(404, "سند تنظیمات یافت نشد.");
  return value;
}

export const GET = withAdmin<Params>(async (_request, { params }) =>
  Response.json(await readDocument(documentKey(params.key))),
);

export const POST = withAdmin<Params>(async (request, { admin, params }) => {
  const key = documentKey(params.key);
  const body = await readJson(request);
  if (body.action === "discard") {
    await discardDocumentDraft(admin, key, clientIp(request));
  } else if (body.action === "draft" || body.action === "publish") {
    await writeDocument(admin, key, body.data, body.action, clientIp(request));
  } else {
    throw new HttpError(400, "عملیات ناشناخته.");
  }
  return Response.json(await readDocument(key));
});
