import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { panelComparisons, notifications } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";

const panelPatchSchema = z.object({
  selectAsCore: z.boolean().optional(),
  benchmarkMbps: z.number().min(0).max(10000).optional(),
  benchmarkLatencyMs: z.number().min(0).max(5000).optional(),
  benchmarkRamMb: z.number().min(0).max(65536).optional(),
  testedOnReality: z.boolean().optional(),
  scoreRealitySpeed: z.number().min(1).max(10).optional(),
  scoreMultiNode: z.number().min(1).max(10).optional(),
  scoreSecurity: z.number().min(1).max(10).optional(),
  scoreApi: z.number().min(1).max(10).optional(),
  scoreBranding: z.number().min(1).max(10).optional(),
  scoreLicense: z.number().min(1).max(10).optional(),
  auditSummary: z.string().min(5).max(1500).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json(
      { error: "فقط ادمین ارشد اجازه تغییر تصمیم هسته پنل را دارد." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const panelId = Number(id);
  if (!Number.isInteger(panelId) || panelId <= 0) {
    return NextResponse.json({ error: "شناسه پنل نامعتبر است." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = panelPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "مقادیر ارسالی نامعتبر است." },
        { status: 400 }
      );
    }

    const [target] = await db
      .select()
      .from(panelComparisons)
      .where(eq(panelComparisons.id, panelId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "پنل یافت نشد." }, { status: 404 });
    }

    const { selectAsCore, ...fields } = parsed.data;

    if (selectAsCore) {
      await db.transaction(async (tx) => {
        await tx
          .update(panelComparisons)
          .set({ isSelected: false, updatedAt: new Date() });
        await tx
          .update(panelComparisons)
          .set({ ...fields, isSelected: true, updatedAt: new Date() })
          .where(eq(panelComparisons.id, panelId));
        await tx.insert(notifications).values({
          targetRole: "super_admin",
          severity: "info",
          title: `انتخاب هسته اصلی: ${target.name}`,
          message: `هسته اصلی پروژه با تصمیم ادمین ارشد روی «${target.name}» (${target.licenseName}) تنظیم شد.`,
        });
      });
    } else {
      await db
        .update(panelComparisons)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(panelComparisons.id, panelId));
    }

    const all = await db.select().from(panelComparisons);
    return NextResponse.json({ panels: all });
  } catch (err) {
    console.error("PATCH /api/panels/[id] error:", err);
    return NextResponse.json(
      { error: "خطا در به‌روزرسانی مقایسه پنل." },
      { status: 500 }
    );
  }
}
