import { NextResponse } from "next/server";
import { rateLimit, getRequestIp } from "@/lib/security";
import { authenticateAgent } from "@/lib/node-agent";
import { coreEpochSchema, leaseNodeCommands } from "@/lib/node-sync";
import { AGENT_PROTOCOL } from "@/lib/node-readiness";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store" };

// A poll leases durable rows; it is not a cacheable read.
export async function POST(req: Request) {
  const limit = rateLimit(`agent-pending:${getRequestIp(req)}`, 240, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "تعداد درخواست‌ها زیاد است." }, {
    status: 429, headers: { ...privateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
  });
  const node = await authenticateAgent(req);
  if (!node) return NextResponse.json({ error: "احراز هویت Agent نامعتبر است." }, { status: 401, headers: privateHeaders });
  if (req.headers.get("x-sonic-agent-protocol") !== AGENT_PROTOCOL) {
    return NextResponse.json({ error: "Agent باید به نسخهٔ صف جدید به‌روزرسانی شود." }, { status: 426, headers: privateHeaders });
  }
  const parsed = coreEpochSchema.safeParse(req.headers.get("x-sonic-core-epoch"));
  if (!parsed.success) return NextResponse.json({ error: "شناسهٔ اجرای هسته نامعتبر است." }, { status: 400, headers: privateHeaders });
  try {
    const result = await leaseNodeCommands(node, parsed.data);
    if (!result) return NextResponse.json({ error: "ابتدا وضعیت اجرای هسته را از heartbeat تأیید کنید." }, { status: 409, headers: privateHeaders });
    return NextResponse.json(result, { headers: privateHeaders });
  } catch {
    return NextResponse.json({ error: "خواندن صف ممکن نشد." }, { status: 500, headers: privateHeaders });
  }
}

export async function GET(req: Request) {
  const node = await authenticateAgent(req);
  return NextResponse.json({ error: node ? "صف Agent جدید از POST استفاده می‌کند." : "احراز هویت Agent نامعتبر است." }, {
    status: node ? 426 : 401, headers: privateHeaders,
  });
}
