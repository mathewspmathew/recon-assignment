import { connection } from "next/server";
import { db, newId, violationRows } from "@/lib/server/db";
import { bad, body, ok } from "@/lib/server/http";

const WEEK = 7 * 86_400_000;

export async function GET() {
  await connection();
  const d = db();
  const rows = violationRows();
  return ok(
    d.projects.map((p) => ({
      ...p,
      ruleCount: d.rules.filter((r) => r.projectId === p.id).length,
      violationsThisWeek: rows.filter((r) => r.projectName === p.name && Date.parse(r.createdAt) > Date.now() - WEEK).length,
    })),
  );
}

export async function POST(req: Request) {
  const { name, description, userId } = await body<{ name?: string; description?: string; userId?: string }>(req);
  if (!name?.trim()) return bad("Give the project a name.");
  const project = {
    id: newId("p"),
    name: name.trim(),
    description: description?.trim() ?? "",
    memberIds: userId ? [userId] : [],
  };
  db().projects.push(project);
  return ok(project, 201);
}
