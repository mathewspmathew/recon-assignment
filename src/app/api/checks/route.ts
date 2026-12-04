import { connection } from "next/server";
import { runCheck } from "@/lib/server/checks/keyword";
import { getDb } from "@/lib/server/db/client";
import { bad, body, ok } from "@/lib/server/http";
import { listChecks, listViolations } from "@/lib/server/repo/checks";
import type { Outcome, Scope, Tool } from "@/lib/types";

const outcomeOf = (v: string | null): Outcome | undefined =>
  v === "pending" || v === "complied" || v === "overridden" ? v : undefined;

/**
 * GET /api/checks?view=violations&scope=org&projectId=…&user=…&outcome=…&minPriority=…&ruleId=…
 * GET /api/checks?view=all   (every check, including ones with no conflict)
 */
export async function GET(req: Request) {
  await connection();
  const p = new URL(req.url).searchParams;
  const db = getDb();
  const projectId = p.get("projectId") ?? undefined;
  const user = p.get("user") ?? undefined;
  const outcome = outcomeOf(p.get("outcome"));

  if ((p.get("view") ?? "violations") === "all") return ok(await listChecks(db, { projectId, userId: user, outcome }));

  const scope = p.get("scope");
  return ok(
    await listViolations(db, {
      scope: scope === "org" || scope === "project" ? (scope as Scope) : undefined,
      projectId,
      user,
      outcome,
      ruleId: p.get("ruleId") ?? undefined,
      minPriority: Number(p.get("minPriority") ?? 1) || 1,
    }),
  );
}

export async function POST(req: Request) {
  const input = await body<{ userId?: string; projectId?: string; prompt?: string; tool?: Tool; weekday?: number }>(req);
  if (!input.prompt?.trim()) return bad("Type what you want the AI to do.");
  if (!input.userId || !input.projectId) return bad("Pick who is asking and which project.");
  try {
    const check = await runCheck({
      userId: input.userId,
      projectId: input.projectId,
      prompt: input.prompt.trim(),
      tool: input.tool ?? "Playground",
      weekday: input.weekday,
    });
    return ok(check, 201);
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Check failed.");
  }
}
