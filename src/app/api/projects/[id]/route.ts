import { db } from "@/lib/server/db";
import { bad, ok, type IdParams } from "@/lib/server/http";

export async function GET(_req: Request, { params }: IdParams) {
  const { id } = await params;
  const d = db();
  const project = d.projects.find((p) => p.id === id);
  if (!project) return bad("Project not found.", 404);
  return ok({ ...project, members: d.members.filter((m) => project.memberIds.includes(m.id)) });
}
