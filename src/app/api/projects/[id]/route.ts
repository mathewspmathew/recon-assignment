import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { bad, ok, type IdParams } from "@/lib/server/http";
import { getProject } from "@/lib/server/repo/org";

export async function GET(_req: Request, { params }: IdParams) {
  await connection();
  const { id } = await params;
  const project = await getProject(getDb(), id);
  if (!project) return bad("Project not found.", 404);
  return ok(project);
}
