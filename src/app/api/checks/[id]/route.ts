import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { bad, ok, type IdParams } from "@/lib/server/http";
import { getCheck } from "@/lib/server/repo/checks";

export async function GET(_req: Request, { params }: IdParams) {
  await connection();
  const { id } = await params;
  const check = await getCheck(getDb(), id);
  if (!check) return bad("Check not found.", 404);
  return ok(check);
}
