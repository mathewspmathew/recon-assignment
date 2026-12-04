import { getDb } from "@/lib/server/db/client";
import { ok } from "@/lib/server/http";
import { resetDatabase } from "@/lib/server/db/seed";

export async function POST() {
  await resetDatabase(getDb());
  return ok({ reset: true });
}
