import "dotenv/config";
import { db } from "../src/db";
import { users, resellers } from "../src/db/schema";
import { eq } from "drizzle-orm";

async function main() {
  const [admin] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.role, "super_admin")).limit(1);
  if (!admin) throw new Error("No super_admin exists; bootstrap the administrator first.");
  const [existing] = await db.select({ id: resellers.id, isAdminOwned: resellers.isAdminOwned }).from(resellers).where(eq(resellers.userId, admin.id)).limit(1);
  if (existing) {
    if (!existing.isAdminOwned) throw new Error("Admin already owns a non-admin tenant; manual review required.");
    console.log(`Sonic Direct tenant already present (id=${existing.id}).`);
    return;
  }
  const [created] = await db.insert(resellers).values({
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
    notes: "Tenant داخلی ادمین ارشد برای کانفیگ‌های شخصی؛ نامحدود و جدا از فروشنده‌ها.",
  }).returning({ id: resellers.id, tenantCode: resellers.tenantCode });
  console.log(`Created ${created.tenantCode} (id=${created.id}).`);
}
main().then(() => process.exit(0)).catch((error) => { console.error(error.message); process.exit(1); });
