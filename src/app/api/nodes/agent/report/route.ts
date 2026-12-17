import { NextResponse } from "next/server";
import { rateLimit, getRequestIp } from "@/lib/security";
import { authenticateAgent } from "@/lib/node-agent";
import { acceptNodeReport, nodeReportSchema } from "@/lib/node-sync";
import { AGENT_PROTOCOL } from "@/lib/node-readiness";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function POST(req: Request) {
  const limit = rateLimit(`agent-report:${getRequestIp(req)}`, 240, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "تعداد درخواست‌ها زیاد است." }, {
    status: 429, headers: { ...privateHeaders, "Retry-After": String(limit.retryAfterSeconds) },
  });
  const identity = await authenticateAgent(req);
  if (!identity) return NextResponse.json({ error: "احراز هویت Agent نامعتبر است." }, { status: 401, headers: privateHeaders });
  if (req.headers.get("x-sonic-agent-protocol") !== AGENT_PROTOCOL) {
    return NextResponse.json({ error: "Agent باید به نسخهٔ صف جدید به‌روزرسانی شود." }, { status: 426, headers: privateHeaders });
  }
  const parsed = nodeReportSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "گزارش Agent معتبر نیست." }, { status: 400, headers: privateHeaders });
  try {
    const result = await acceptNodeReport(identity, parsed.data);
    if (!result) return NextResponse.json({ error: "گزارش مربوط به اجرای فعلی هسته نیست یا heartbeat معتبر نیست." }, { status: 409, headers: privateHeaders });
    return NextResponse.json({ ok: true, ...result }, { headers: privateHeaders });
  } catch {
    return NextResponse.json({ error: "ثبت گزارش ممکن نشد؛ همان فرمان دوباره در صف می‌ماند." }, { status: 500, headers: privateHeaders });
  }
}
