import { db } from "@/lib/server/db";
import { bad, body, ok, type IdParams } from "@/lib/server/http";
import type { Role } from "@/lib/types";

export async function PATCH(req: Request, { params }: IdParams) {
  const { id } = await params;
  const patch = await body<{ onCall?: boolean; role?: Role }>(req);
  const d = db();
  const member = d.members.find((m) => m.id === id);
  if (!member) return bad("Member not found.", 404);
  if (patch.onCall) for (const m of d.members) m.onCall = m.id === id;
  else if (patch.onCall === false) member.onCall = false;
  if (patch.role) member.role = patch.role;
  return ok(member);
}
