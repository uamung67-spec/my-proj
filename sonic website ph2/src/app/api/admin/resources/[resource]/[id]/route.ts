import { isResourceKey } from "@/lib/cms/resources";
import { deleteRow, discardRowDraft, getRow, updateRow, type ItemAction } from "@/lib/cms/store";
import { HttpError, parseId, readJson, withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";

type Params = { resource: string; id: string };
const ACTIONS: ItemAction[] = ["save", "draft", "publish", "unpublish", "archive"];

function resolve(params: Params) {
  if (!isResourceKey(params.resource)) throw new HttpError(404, "بخش یافت نشد.");
  return { key: params.resource, id: parseId(params.id) };
}

export const GET = withAdmin<Params>(async (_request, { params }) => {
  const { key, id } = resolve(params);
  const item = await getRow(key, id);
  if (!item) throw new HttpError(404, "مورد یافت نشد.");
  return Response.json({ item });
});

export const PUT = withAdmin<Params>(async (request, { admin, params }) => {
  const { key, id } = resolve(params);
  const body = await readJson(request);
  if (body.action === "discard") {
    await discardRowDraft(admin, key, id, clientIp(request));
    return Response.json({ item: await getRow(key, id) });
  }
  const action = ACTIONS.find((a) => a === body.action) ?? "save";
  const item = await updateRow(admin, key, id, body.data, action, clientIp(request));
  return Response.json({ item });
});

export const DELETE = withAdmin<Params>(async (request, { admin, params }) => {
  const { key, id } = resolve(params);
  await deleteRow(admin, key, id, clientIp(request));
  return Response.json({ ok: true });
});
