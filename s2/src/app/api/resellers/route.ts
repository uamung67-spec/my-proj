import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  resellers,
  users,
  clientConfigs,
  quotaTransactions,
  notifications,
} from "@/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { getSession, hashPassword } from "@/lib/auth";
import { computeResellerBalances } from "@/lib/quota-engine";
import { daysUntil, roundGb } from "@/lib/utils";
import { passwordSchema, safeUrlSchema, hostnameSchema } from "@/lib/security";

const createResellerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
  password: passwordSchema,
  telegramHandle: z.string().max(60).optional().default(""),
  totalQuotaGb: z.number().min(10).max(100000),
  durationDays: z.number().int().min(1).max(365),
  warningThresholdPercent: z.number().int().min(50).max(99).optional().default(80),
  customSubdomain: hostnameSchema.optional().default(""),
  customBrandName: z.string().max(60).optional().default(""),
  customPrimaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")).default(""),
  customRemarkPrefix: z.string().max(40).optional().default(""),
  notes: z.string().max(400).optional().default(""),
});

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }

  try {
    const query =
      session.role === "super_admin"
        ? db.select().from(resellers).orderBy(asc(resellers.id))
        : session.resellerId
          ? db
              .select()
              .from(resellers)
              .where(eq(resellers.id, session.resellerId))
          : null;

    if (!query) {
      return NextResponse.json({ resellers: [] });
    }

    const rows = await query;
    const cfgStats = await db
      .select({
        resellerId: clientConfigs.resellerId,
        activeCount: sql<number>`count(*) filter (where ${clientConfigs.status} = 'active')::int`,
        activeUsedGb: sql<number>`coalesce(sum(${clientConfigs.usedGb}) filter (where ${clientConfigs.status} = 'active'), 0)::float8`,
        totalRevenueToman: sql<number>`coalesce(sum(${clientConfigs.priceToman}), 0)::bigint`,
      })
      .from(clientConfigs)
      .groupBy(clientConfigs.resellerId);

    const enriched = rows.map((r) => {
      const bal = computeResellerBalances(r);
      const stat = cfgStats.find((s) => s.resellerId === r.id);
      const daysLeft = daysUntil(r.expiresAt);
      const liveTotalUsedGb = roundGb(bal.usedTrafficGb + (stat?.activeUsedGb ?? 0));
      const lowQuotaAlert =
        bal.totalQuotaGb > 0 &&
        ((bal.totalQuotaGb - bal.availableGb) / bal.totalQuotaGb) * 100 >=
          r.warningThresholdPercent;
      const nearExpiryAlert = daysLeft <= r.warningDaysLeft && daysLeft > 0;

      const { notes: _internalNotes, ...safeReseller } = r;
      return {
        ...safeReseller,
        ...(session.role === "super_admin" ? { notes: _internalNotes } : {}),
        ...bal,
        activeConfigCount: stat?.activeCount ?? 0,
        activeUsedGb: roundGb(stat?.activeUsedGb ?? 0),
        liveTotalUsedGb,
        totalRevenueToman: Number(stat?.totalRevenueToman ?? 0),
        daysLeft,
        lowQuotaAlert,
        nearExpiryAlert,
      };
    });

    return NextResponse.json({ resellers: enriched });
  } catch (err) {
    console.error("GET /api/resellers error:", err);
    return NextResponse.json(
      { error: "خطا در دریافت لیست فروشنده‌ها." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json(
      { error: "فقط ادمین ارشد اجازه تعریف فروشنده جدید را دارد." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createResellerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات فروشنده نامعتبر است." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const tenantCode = `TEN-${d.username.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)}-${Math.floor(10 + Math.random() * 89)}`;
    const expiresAt = new Date(
      Date.now() + d.durationDays * 24 * 60 * 60 * 1000
    );

    const created = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          email: d.email.trim().toLowerCase(),
          username: d.username.trim().toLowerCase(),
          displayName: `فروشنده ${d.name.trim()}`,
          role: "reseller",
          passwordHash: hashPassword(d.password),
          mustChangePassword: true,
          isActive: true,
        })
        .returning();

      const [r] = await tx
        .insert(resellers)
        .values({
          userId: u.id,
          tenantCode,
          name: d.name.trim(),
          email: d.email.trim().toLowerCase(),
          telegramHandle: d.telegramHandle,
          totalQuotaGb: roundGb(d.totalQuotaGb),
          reservedQuotaGb: 0,
          usedTrafficGb: 0,
          lockedCreditGb: 0,
          expiresAt,
          status: "active",
          warningThresholdPercent: d.warningThresholdPercent,
          customSubdomain: d.customSubdomain,
          customBrandName: d.customBrandName,
          customPrimaryColor: d.customPrimaryColor,
          customRemarkPrefix: d.customRemarkPrefix,
          notes: d.notes,
        })
        .returning();

      await tx.insert(quotaTransactions).values({
        resellerId: r.id,
        type: "rental_grant",
        amountGb: roundGb(d.totalQuotaGb),
        isLocked: false,
        balanceAfterAvailableGb: roundGb(d.totalQuotaGb),
        lockedAfterGb: 0,
        description: `ساخت حساب مستأجر و تخصیص سهمیه اولیه ${roundGb(d.totalQuotaGb)} GB به مدت ${d.durationDays} روز`,
        actorName: session.displayName,
      });

      await tx.insert(notifications).values({
        resellerId: r.id,
        targetRole: "super_admin",
        severity: "success",
        title: `ساخت حساب فروشنده جدید: ${r.name}`,
        message: `فروشنده «${r.name}» با سهمیه ${roundGb(d.totalQuotaGb)} GB و جداسازی کامل مستأجر ایجاد شد.`,
      });

      return r;
    });

    return NextResponse.json({ reseller: created }, { status: 201 });
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e?.code === "23505") {
      return NextResponse.json(
        { error: "ایمیل یا نام کاربری فروشنده تکراری است." },
        { status: 409 }
      );
    }
    console.error("POST /api/resellers error:", err);
    return NextResponse.json(
      { error: "خطا در ایجاد حساب فروشنده." },
      { status: 500 }
    );
  }
}
