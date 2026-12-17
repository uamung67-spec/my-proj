import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { QuotaError, readRequestId, settleClientConfigTransactional } from "@/lib/quota-engine";
import { mutationGuard } from "@/lib/security";

const headers = { "Cache-Control": "private, no-store" };

export async function closeConfigRequest(req: Request, rawId: string, mode: "terminate" | "expire_settle") {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401, headers });
  const configId = Number(rawId);
  if (!/^\d+$/.test(rawId) || !Number.isInteger(configId) || configId < 1 || configId > 2147483647) {
    return NextResponse.json({ error: "شناسهٔ کانفیگ نامعتبر است." }, { status: 400, headers });
  }
  try {
    let bodyId: unknown;
    const text = (await req.text()).trim();
    if (text) {
      let body: unknown;
      try { body = JSON.parse(text); } catch { body = null; }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json({ error: "بدنهٔ درخواست معتبر نیست." }, { status: 400, headers });
      }
      bodyId = Reflect.get(body, "requestId");
    }
    const result = await settleClientConfigTransactional({
      configId, mode, requestId: readRequestId(req, bodyId), actorUserId: session.userId,
      actorRole: session.role, actorResellerId: session.resellerId, actorName: session.displayName,
    });
    return NextResponse.json(result, { status: result.pending ? 202 : 200, headers });
  } catch (err) {
    if (err instanceof QuotaError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status, headers });
    return NextResponse.json({ error: "ثبت درخواست قطع یا تسویه ممکن نشد." }, { status: 500, headers });
  }
}
