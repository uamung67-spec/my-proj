import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  resellers,
  clientConfigs,
  quotaTransactions,
  nodes,
  notifications,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { computeResellerBalances } from "@/lib/quota-engine";
import { daysUntil, roundGb } from "@/lib/utils";
import { safeUrlSchema, hostnameSchema, mutationGuard } from "@/lib/security";
import { loadConfigLocations } from "@/lib/config-view";

const patchResellerSchema = z.object({
  customSubdomain: hostnameSchema.optional(),
  customBrandName: z.string().max(60).optional(),
  customPrimaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")).optional(),
  customLogoUrl: safeUrlSchema.optional(),
  customRemarkPrefix: z.string().max(40).optional(),
  customWelcomeText: z.string().max(400).optional(),
  telegramHandle: z.string().max(60).optional(),
  notes: z.string().max(400).optional(),
  simulateExpiryToggle: z.enum(["expire_now", "restore_active"]).optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;
  const resellerId = Number(id);
  if (!Number.isInteger(resellerId) || resellerId <= 0) {
    return NextResponse.json({ error: "شناسه نامعتبر است." }, { status: 400 });
  }

  if (session.role === "reseller" && session.resellerId !== resellerId) {
    return NextResponse.json(
      { error: "شما به اطلاعات این فروشنده دسترسی ندارید (جداسازی مستأجر)." },
      { status: 403 }
    );
  }

  try {
    const [r] = await db
      .select()
      .from(resellers)
      .where(eq(resellers.id, resellerId))
      .limit(1);

    if (!r) {
      return NextResponse.json({ error: "فروشنده یافت نشد." }, { status: 404 });
    }

    const cfgs = await db
      .select()
      .from(clientConfigs)
      .where(eq(clientConfigs.resellerId, resellerId))
      .orderBy(desc(clientConfigs.createdAt));

    const allNodes = await db.select({ id: nodes.id, name: nodes.name, code: nodes.code, country: nodes.country,
      flagEmoji: nodes.flagEmoji, protocol: nodes.protocol, status: nodes.status }).from(nodes);
    const locations = await loadConfigLocations(cfgs.map((c) => c.id));
    const txs = await db
      .select()
      .from(quotaTransactions)
      .where(eq(quotaTransactions.resellerId, resellerId))
      .orderBy(desc(quotaTransactions.createdAt))
      .limit(50);

    const bal = computeResellerBalances(r);
    const activeUsedGb = roundGb(
      cfgs
        .filter((c) => c.status === "active" || c.status === "revoking")
        .reduce((acc, c) => acc + c.usedGb, 0)
    );

    const configsWithNode = cfgs.map((c) => ({
      ...c,
      node: c.nodeId ? allNodes.find((n) => n.id === c.nodeId) ?? null : null,
      daysLeft: daysUntil(c.expiresAt),
      locations: locations.get(c.id) ?? [],
    }));

    const { notes: _internalNotes, ...safeReseller } = r;
    return NextResponse.json({
      reseller: {
        ...safeReseller,
        ...(session.role === "super_admin" ? { notes: _internalNotes } : {}),
        ...bal,
        activeUsedGb,
        liveTotalUsedGb: roundGb(bal.usedTrafficGb + activeUsedGb),
        daysLeft: daysUntil(r.expiresAt),
      },
      configs: configsWithNode,
      transactions: txs,
      nodes: allNodes,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("GET /api/resellers/[id] error:", err);
    return NextResponse.json(
      { error: "خطا در دریافت جزئیات فروشنده." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;
  const resellerId = Number(id);
  if (!Number.isInteger(resellerId) || resellerId <= 0) {
    return NextResponse.json({ error: "شناسه نامعتبر است." }, { status: 400 });
  }

  if (session.role === "reseller" && session.resellerId !== resellerId) {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = patchResellerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "مقادیر نامعتبر." }, { status: 400 });
    }

    const { simulateExpiryToggle, ...brandFields } = parsed.data;
    const updateData: Record<string, unknown> = {
      ...brandFields,
      updatedAt: new Date(),
    };

    if (session.role !== "super_admin" && brandFields.notes !== undefined) return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
    if (simulateExpiryToggle) {
      if (process.env.SEED_DEMO_DATA !== "true") {
        return NextResponse.json({ error: "تغییر شبیه‌سازی‌شدهٔ سررسید در این محیط غیرفعال است." }, { status: 409 });
      }
      if (session.role !== "super_admin" || resellerId === session.resellerId) {
        return NextResponse.json(
          { error: "فقط ادمین ارشد اجازه تغییر وضعیت سررسید حساب را دارد." },
          { status: 403 }
        );
      }
      if (simulateExpiryToggle === "expire_now") {
        updateData.status = "expired";
        updateData.expiresAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
        await db.insert(notifications).values({
          resellerId,
          targetRole: "all",
          severity: "critical",
          title: "شبیه‌سازی سررسید حساب فروشنده (تست قاعده ۶)",
          message:
            "حساب به حالت منقضی رفت. کانفیگ‌های فعال قبلی همچنان کار می‌کنند، ساخت کانفیگ جدید مسدود است و هر برگشتی از این لحظه «ثبت ولی قفل» می‌شود.",
        });
      } else {
        updateData.status = "active";
        updateData.expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      }
    }

    const [updated] = await db
      .update(resellers)
      .set(updateData)
      .where(eq(resellers.id, resellerId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "فروشنده یافت نشد." }, { status: 404 });
    }

    const { notes, ...safeUpdated } = updated;
    return NextResponse.json({ reseller: session.role === "super_admin" ? { ...safeUpdated, notes } : safeUpdated }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("PATCH /api/resellers/[id] error:", err);
    return NextResponse.json(
      { error: "خطا در ویرایش فروشنده." },
      { status: 500 }
    );
  }
}
