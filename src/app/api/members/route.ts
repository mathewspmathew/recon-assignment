import { connection } from "next/server";
import { db, newId } from "@/lib/server/db";
import { bad, body, ok } from "@/lib/server/http";
import type { Member, Role } from "@/lib/types";

export async function GET() {
  await connection();
  return ok(db().members);
}

/** Free login: find a member by email, or add them. */
export async function POST(req: Request) {
  const { name, email, role } = await body<{ name?: string; email?: string; role?: Role }>(req);
  if (!name?.trim() || !email?.trim()) return bad("Enter a name and an email.");
  const d = db();
  const existing = d.members.find((m) => m.email.toLowerCase() === email.trim().toLowerCase());
  if (existing) return ok(existing);
  const member: Member = {
    id: newId("u"),
    name: name.trim(),
    email: email.trim(),
    role: role === "lead" ? "lead" : "engineer",
    title: role === "lead" ? "Tech lead" : "Engineer",
    onCall: false,
  };
  d.members.push(member);
  for (const p of d.projects) p.memberIds.push(member.id);
  return ok(member, 201);
}
