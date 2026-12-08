import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { ok } from "@/lib/server/http";
import { getStats } from "@/lib/server/repo/checks";

export async function GET() {
  await connection();
  return ok(await getStats(getDb()));
}
