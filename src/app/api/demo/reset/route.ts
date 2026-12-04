import { resetDb } from "@/lib/server/db";
import { ok } from "@/lib/server/http";

export async function POST() {
  resetDb();
  return ok({ reset: true });
}
