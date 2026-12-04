import { migrate } from "drizzle-orm/neon-http/migrator";
import { createDb } from "@/lib/server/db/client";
import { resetDatabase } from "@/lib/server/db/seed";

/** `migrate` applies drizzle/ migrations to DATABASE_URL; `seed` wipes it and loads the demo data. */
async function main() {
  const cmd = process.argv[2];
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url);
  if (cmd === "migrate") {
    await migrate(db, { migrationsFolder: "drizzle" });
    console.log("Migrations applied.");
  } else if (cmd === "seed") {
    await resetDatabase(db);
    console.log("Database reset and seeded with the Northwind demo data.");
  } else {
    throw new Error(`Unknown command "${cmd}". Use: migrate | seed`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
