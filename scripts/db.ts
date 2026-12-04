import { migrate } from "drizzle-orm/neon-http/migrator";
import { createDb } from "@/lib/server/db/client";

/** `migrate` applies drizzle/ migrations to DATABASE_URL. */
async function main() {
  const cmd = process.argv[2];
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url);
  if (cmd === "migrate") {
    await migrate(db, { migrationsFolder: "drizzle" });
    console.log("Migrations applied.");
  } else {
    throw new Error(`Unknown command "${cmd}". Use: migrate`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
