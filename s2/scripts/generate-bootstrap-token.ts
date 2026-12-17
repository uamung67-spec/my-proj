import "dotenv/config";
import crypto from "crypto";
import { db } from "../src/db";
import { bootstrapTokens, users } from "../src/db/schema";
import { eq } from "drizzle-orm";

async function main() {
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin")).limit(1);
  if (admin) throw new Error("An administrator already exists. No bootstrap token was generated.");
  const raw = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  await db.insert(bootstrapTokens).values({ tokenHash: hash, expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
  console.log(`Open /setup and enter this one-time token (valid for 60 minutes):\n${raw}`);
}
main().then(() => process.exit(0)).catch((error) => { console.error(error.message); process.exit(1); });
