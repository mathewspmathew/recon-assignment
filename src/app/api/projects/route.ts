import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { bad, body, ok } from "@/lib/server/http";
import { createProject, listProjects } from "@/lib/server/repo/org";

export async function GET() {
  await connection();
  return ok(await listProjects(getDb()));
}

export async function POST(req: Request) {
  const { name, description, userId } = await body<{ name?: string; description?: string; userId?: string }>(req);
  if (!name?.trim()) return bad("Give the project a name.");
  return ok(await createProject(getDb(), { name, description, userId }), 201);
}
