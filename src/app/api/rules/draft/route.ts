import { draftRule } from "@/lib/server/drafter";
import { bad, body, ok } from "@/lib/server/http";
import type { Scope } from "@/lib/types";

export async function POST(req: Request) {
  const input = await body<{ raw?: string; topicId?: string; scope?: Scope; projectId?: string | null }>(req);
  if (!input.raw?.trim()) return bad("Write the rule in your own words first.");
  // Stand-in for model latency until the LLM drafter is wired in.
  await new Promise((r) => setTimeout(r, 700));
  return ok(
    await draftRule({
      raw: input.raw,
      topicId: input.topicId ?? "",
      scope: input.scope === "project" ? "project" : "org",
      projectId: input.projectId ?? null,
    }),
  );
}
