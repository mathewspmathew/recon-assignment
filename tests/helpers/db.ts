import { createDb, type Db } from "@/lib/server/db/client";
import { seedDatabase, truncateAll } from "@/lib/server/db/seed";

/**
 * Wipes the recon-test Neon database and seeds it (unless `seed: false`).
 * Refuses to run unless DATABASE_URL points at TEST_DATABASE_HOST.
 */
export async function createTestDb(opts: { seed?: boolean } = {}): Promise<Db> {
  const url = process.env.DATABASE_URL;
  const host = process.env.TEST_DATABASE_HOST;
  if (!url || !host || !url.includes(host)) throw new Error("createTestDb: DATABASE_URL is not the recon-test database.");
  const db = createDb(url);
  await truncateAll(db);
  if (opts.seed !== false) await seedDatabase(db);
  return db;
}
