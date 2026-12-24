import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "@/db";
import { seed } from "@/db/seed";

/** Applies SQL migrations and first-run content when the server boots. */
export async function bootstrapDatabase() {
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock(727274)");
    const { rows } = await client.query<{ has_tables: boolean; has_journal: boolean }>(
      "select to_regclass('public.documents') is not null as has_tables, to_regclass('drizzle.__drizzle_migrations') is not null as has_journal",
    );
    // Skip when tables were created with `drizzle-kit push` (no migration journal).
    if (!rows[0].has_tables || rows[0].has_journal) {
      await migrate(db, { migrationsFolder: path.join(/* turbopackIgnore: true */ process.cwd(), "drizzle") });
    }
    await seed();
  } catch (error) {
    console.error("[bootstrap] database setup failed", error);
  } finally {
    await client.query("select pg_advisory_unlock(727274)").catch(() => undefined);
    client.release();
  }
}
