import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { db } from "@/db";
import { users, bootstrapTokens, resellers } from "@/db/schema";
import { eq, and, isNull, gt } from "drizzle-orm";
import { hashPassword } from "@/lib/auth";
import { passwordSchema, mutationGuard, rateLimit, getRequestIp } from "@/lib/security";

const schema = z.object({
  token: z.string().min(20).max(200),
  email: z.string().email().max(120),
  username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
  password: passwordSchema,
});

export async function POST(req: Request) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  if (!rateLimit(`bootstrap:${getRequestIp(req)}`, 5, 60_000).allowed) {
    return NextResponse.json({ error: "تعداد تلاش‌ها زیاد است." }, { status: 429 });
  }
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر." }, { status: 400 });
    const [existingAdmin] = await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin")).limit(1);
    if (existingAdmin) return NextResponse.json({ error: "ادمین ارشد از قبل وجود دارد." }, { status: 409 });

    const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
    const result = await db.transaction(async (tx) => {
      const [token] = await tx.select().from(bootstrapTokens).where(and(eq(bootstrapTokens.tokenHash, tokenHash), isNull(bootstrapTokens.usedAt), gt(bootstrapTokens.expiresAt, new Date()))).for("update").limit(1);
      if (!token) return null;
      const [admin] = await tx.insert(users).values({
        email: parsed.data.email.trim().toLowerCase(),
        username: parsed.data.username.trim().toLowerCase(),
        displayName: "ادمین ارشد Sonic Panel",
        role: "super_admin",
        passwordHash: hashPassword(parsed.data.password),
        mustChangePassword: false,
        isActive: true,
      }).returning({ id: users.id, email: users.email });
      await tx.insert(resellers).values({
        userId: admin.id,
        tenantCode: "TEN-SONIC-DIRECT",
        name: "Sonic Direct",
        email: admin.email,
        isAdminOwned: true,
        unlimitedQuota: true,
        totalQuotaGb: 1_000_000_000_000,
        reservedQuotaGb: 0,
        usedTrafficGb: 0,
        lockedCreditGb: 0,
        expiresAt: new Date("2999-12-31T00:00:00.000Z"),
        status: "active",
      });
      await tx.update(bootstrapTokens).set({ usedAt: new Date() }).where(eq(bootstrapTokens.id, token.id));
      return admin;
    });
    if (!result) return NextResponse.json({ error: "توکن نامعتبر، منقضی یا قبلاً استفاده‌شده است." }, { status: 400 });
    return NextResponse.json({ ok: true, message: "ادمین ارشد ساخته شد. اکنون می‌توانید وارد شوید." }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return NextResponse.json({ error: "ایمیل یا نام کاربری تکراری است." }, { status: 409 });
    return NextResponse.json({ error: "خطا در راه‌اندازی." }, { status: 500 });
  }
}
