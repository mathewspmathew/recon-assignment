import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { testEnv } from "./env";

/** Runs the migrations once per `npm test`, on the recon-test database only. */
export default async function setup() {
  const env = testEnv();
  await migrate(drizzle(neon(env.DATABASE_URL)), { migrationsFolder: "drizzle" });
}
