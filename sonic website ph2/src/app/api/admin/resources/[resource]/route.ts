import { isResourceKey } from "@/lib/cms/resources";
import { createRow, listRows, reorderRows } from "@/lib/cms/store";
import { HttpError, readJson, withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";

type Params = { resource: string };

function resourceKey(value: string) {
  if (!isResourceKey(value)) throw new HttpError(404, "بخش یافت نشد.");
  return value;
}

export const GET = withAdmin<Params>(async (_request, { params }) =>
  Response.json({ items: await listRows(resourceKey(params.resource)) }),
);

export const POST = withAdmin<Params>(async (request, { admin, params }) => {
  const key = resourceKey(params.resource);
  const body = await readJson(request);
  if (body.action === "reorder") {
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isInteger) : [];
    await reorderRows(admin, key, ids, clientIp(request));
    return Response.json({ ok: true });
  }
  const action = body.action === "publish" ? "publish" : "draft";
  const item = await createRow(admin, key, body.data, action, clientIp(request));
  return Response.json({ item }, { status: 201 });
});
