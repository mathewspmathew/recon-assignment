import { getDb } from "@/lib/server/db/client";
import { bad, body, ok, type IdParams } from "@/lib/server/http";
import { updateMember } from "@/lib/server/repo/org";
import type { Role } from "@/lib/types";

export async function PATCH(req: Request, { params }: IdParams) {
  const { id } = await params;
  const patch = await body<{ onCall?: boolean; role?: Role }>(req);
  const member = await updateMember(getDb(), id, patch);
  if (!member) return bad("Member not found.", 404);
  return ok(member);
}
