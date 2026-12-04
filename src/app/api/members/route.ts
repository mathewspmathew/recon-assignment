import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { bad, body, ok } from "@/lib/server/http";
import { listMembers, upsertMember } from "@/lib/server/repo/org";
import type { Role } from "@/lib/types";

export async function GET() {
  await connection();
  return ok(await listMembers(getDb()));
}

/** Free login: find a member by email, or add them. */
export async function POST(req: Request) {
  const { name, email, role } = await body<{ name?: string; email?: string; role?: Role }>(req);
  if (!name?.trim() || !email?.trim()) return bad("Enter a name and an email.");
  const { member, created } = await upsertMember(getDb(), { name, email, role });
  return ok(member, created ? 201 : 200);
}
