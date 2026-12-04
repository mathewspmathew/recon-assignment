import { db } from "@/lib/server/db";
import { bad, ok, type IdParams } from "@/lib/server/http";

export async function GET(_req: Request, { params }: IdParams) {
  const { id } = await params;
  const check = db().checks.find((c) => c.id === id);
  if (!check) return bad("Check not found.", 404);
  return ok(check);
}
