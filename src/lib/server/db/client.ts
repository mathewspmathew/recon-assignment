import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export type Db = NeonHttpDatabase<typeof schema>;

/** Cached on globalThis so dev hot reloads reuse one client. */
const g = globalThis as unknown as { __reconDb?: Db; __reconTestDb?: Db | null };

export function createDb(url: string): Db {
  return drizzle(neon(url), { schema });
}

export function getDb(): Db {
  if (g.__reconTestDb) return g.__reconTestDb;
  if (!g.__reconDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__reconDb = createDb(url);
  }
  return g.__reconDb;
}

/** Tests point getDb() at the recon-test database; null restores the default. */
export function setDbForTests(db: Db | null) {
  g.__reconTestDb = db;
}
