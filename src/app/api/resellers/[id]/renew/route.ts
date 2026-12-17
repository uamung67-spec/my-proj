import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { renewResellerTransactional, QuotaError } from "@/lib/quota-engine";

const renewSchema = z.object({
  addDays: z.number().int().min(1).max(365),
  addQuotaGb: z.number().min(0).max(50000).default(0),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json(
      { error: "فقط ادمین ارشد اجازه تمدید حساب فروشنده را دارد." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const resellerId = Number(id);
  if (!Number.isInteger(resellerId) || resellerId <= 0) {
    return NextResponse.json({ error: "شناسه نامعتبر." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = renewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "مقادیر تمدید نامعتبر است." }, { status: 400 });
    }

    const result = await renewResellerTransactional({
      resellerId,
      addDays: parsed.data.addDays,
      addQuotaGb: parsed.data.addQuotaGb,
      actorName: session.displayName,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof QuotaError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    console.error("POST /api/resellers/[id]/renew error:", err);
    return NextResponse.json(
      { error: "خطا در تمدید حساب فروشنده." },
      { status: 500 }
    );
  }
}
