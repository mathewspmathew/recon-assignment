import { connection } from "next/server";
import { stats } from "@/lib/server/db";
import { ok } from "@/lib/server/http";

export async function GET() {
  await connection();
  return ok(stats());
}
