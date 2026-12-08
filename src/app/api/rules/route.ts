import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { requirePasscode } from "@/lib/server/passcode";
import { bad, body, ok } from "@/lib/server/http";
import { createRule, listRules } from "@/lib/server/repo/rules";
import type { RuleSource, Scope } from "@/lib/types";

/**
 * GET /api/rules?scope=org
 * GET /api/rules?scope=project&projectId=p-billing
 * GET /api/rules?projectId=p-billing&includeOrg=1   (everything that applies to a project)
 */
export async function GET(req: Request) {
  await connection();
  const p = new URL(req.url).searchParams;
  const scope = p.get("scope");
  return ok(
    await listRules(getDb(), {
      scope: scope === "org" || scope === "project" ? scope : undefined,
      projectId: p.get("projectId") ?? undefined,
      topicId: p.get("topicId") ?? undefined,
      includeOrg: p.get("includeOrg") === "1",
    }),
  );
}

type NewRule = {
  scope?: Scope;
  projectId?: string | null;
  topicId?: string;
  title?: string;
  text?: string;
  appliesWhen?: string;
  priority?: number;
  source?: RuleSource;
  createdBy?: string;
  triggers?: string[];
};

export async function POST(req: Request) {
  const denied = requirePasscode(req);
  if (denied) return denied;
  const input = await body<NewRule>(req);
  if (!input.text?.trim()) return bad("Write the rule first.");
  if (!input.topicId) return bad("Pick a topic.");
  const scope: Scope = input.scope === "project" ? "project" : "org";
  if (scope === "project" && !input.projectId) return bad("Pick the project this rule belongs to.");
  const rule = await createRule(getDb(), {
    scope,
    projectId: scope === "project" ? input.projectId! : null,
    topicId: input.topicId,
    title: input.title ?? "",
    text: input.text,
    appliesWhen: input.appliesWhen ?? "",
    priority: input.priority ?? 5,
    source: input.source === "ai" ? "ai" : "as-written",
    createdBy: input.createdBy ?? "Unknown",
    triggers: Array.isArray(input.triggers) ? input.triggers : undefined,
  });
  return ok(rule, 201);
}
