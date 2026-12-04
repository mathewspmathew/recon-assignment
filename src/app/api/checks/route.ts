import { connection } from "next/server";
import { db, violationRows } from "@/lib/server/db";
import { runCheck } from "@/lib/server/engine";
import { bad, body, ok } from "@/lib/server/http";
import type { Tool } from "@/lib/types";

/**
 * GET /api/checks?view=violations&scope=org&projectId=…&user=…&outcome=…&minPriority=…
 * GET /api/checks?view=all   (every check, including ones with no conflict)
 */
export async function GET(req: Request) {
  await connection();
  const p = new URL(req.url).searchParams;
  const view = p.get("view") ?? "violations";
  const projectId = p.get("projectId");
  const projectName = projectId ? db().projects.find((x) => x.id === projectId)?.name : null;
  const user = p.get("user");
  const outcome = p.get("outcome");
  const ruleId = p.get("ruleId");

  if (view === "all") {
    const checks = db().checks.filter(
      (c) => (!projectId || c.projectId === projectId) && (!user || c.userId === user) && (!outcome || c.outcome === outcome),
    );
    return ok([...checks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  const scope = p.get("scope");
  const minPriority = Number(p.get("minPriority") ?? 1);
  const userName = user ? db().members.find((m) => m.id === user)?.name : null;
  const rows = violationRows().filter(
    (r) =>
      (!scope || r.scope === scope) &&
      (!projectName || r.projectName === projectName) &&
      (!userName || r.userName === userName) &&
      (!outcome || r.outcome === outcome) &&
      (!ruleId || r.ruleId === ruleId) &&
      r.priority >= minPriority,
  );
  return ok(rows);
}

export async function POST(req: Request) {
  const input = await body<{ userId?: string; projectId?: string; prompt?: string; tool?: Tool; weekday?: number }>(req);
  if (!input.prompt?.trim()) return bad("Type what you want the AI to do.");
  if (!input.userId || !input.projectId) return bad("Pick who is asking and which project.");
  try {
    return ok(
      runCheck({
        userId: input.userId,
        projectId: input.projectId,
        prompt: input.prompt.trim(),
        tool: input.tool ?? "Playground",
        weekday: input.weekday,
      }),
      201,
    );
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Check failed.");
  }
}
