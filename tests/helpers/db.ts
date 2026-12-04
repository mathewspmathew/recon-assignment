import { sql } from "drizzle-orm";
import { createDb, type Db } from "@/lib/server/db/client";

const TABLES = [
  "connections",
  "api_keys",
  "check_matches",
  "checks",
  "rule_versions",
  "rules",
  "project_members",
  "projects",
  "topics",
  "members",
  "settings",
];

/**
 * Wipes the recon-test Neon database and (from Task 2) seeds it. Refuses to
 * run unless DATABASE_URL points at TEST_DATABASE_HOST.
 */
export async function createTestDb(opts: { seed?: boolean } = {}): Promise<Db> {
  const url = process.env.DATABASE_URL;
  const host = process.env.TEST_DATABASE_HOST;
  if (!url || !host || !url.includes(host)) throw new Error("createTestDb: DATABASE_URL is not the recon-test database.");
  const db = createDb(url);
  await db.execute(sql.raw(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`));
  void opts;
  return db;
}
