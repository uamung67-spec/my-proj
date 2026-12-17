import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { securitySettings, securityChecklistItems } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { mutationGuard, telegramContactSchema } from "@/lib/security";

const patchSecuritySchema = z.object({
  settings: z.object({
    panelPort: z.number().int().min(1024).max(65535).optional(),
    panelBasePath: z.string().min(2).max(60).optional(),
    httpsEnabled: z.boolean().optional(),
    force2fa: z.boolean().optional(),
    ipAllowlistEnabled: z.boolean().optional(),
    allowedIps: z.string().max(1000).optional(),
    dailyBackupEnabled: z.boolean().optional(),
    firewallPorts: z.string().max(240).optional(),
    vpsSpecsCpu: z.string().max(120).optional(),
    vpsSpecsRam: z.string().max(120).optional(),
    vpsLocation: z.string().max(120).optional(),
    resellerBrandMode: z.enum(["central_only", "optional_per_reseller", "subdomain_enabled"]).optional(),
    adminTelegramId: telegramContactSchema.optional(),
    adminTelegramUsername: telegramContactSchema.optional(),
  }).optional(),
  checklistToggle: z.object({ id: z.number().int().positive(), status: z.enum(["passed", "warning", "pending"]) }).optional(),
});

async function payload() {
  const [settings] = await db.select().from(securitySettings).limit(1);
  const checklist = await db.select().from(securityChecklistItems).orderBy(asc(securityChecklistItems.sortOrder));
  return { settings, checklist };
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (session.role !== "super_admin") return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  return NextResponse.json(await payload(), { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (session.role !== "super_admin") return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  try {
    const parsed = patchSecuritySchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "مقادیر نامعتبر." }, { status: 400 });
    if (parsed.data.settings) {
      const [existing] = await db.select().from(securitySettings).limit(1);
      if (existing) await db.update(securitySettings).set({ ...parsed.data.settings, publicSignupDisabled: true, updatedAt: new Date() }).where(eq(securitySettings.id, existing.id));
    }
    if (parsed.data.checklistToggle) {
      await db.update(securityChecklistItems).set({ status: parsed.data.checklistToggle.status, checkedAt: parsed.data.checklistToggle.status === "passed" ? new Date() : null }).where(eq(securityChecklistItems.id, parsed.data.checklistToggle.id));
    }
    return NextResponse.json(await payload());
  } catch {
    return NextResponse.json({ error: "خطا در ذخیره تنظیمات." }, { status: 500 });
  }
}
