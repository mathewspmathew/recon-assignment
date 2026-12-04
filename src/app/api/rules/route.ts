import { connection } from "next/server";
import { db, deriveHint, newId, withStats } from "@/lib/server/db";
import { bad, body, ok } from "@/lib/server/http";
import type { Rule, RuleSource, Scope } from "@/lib/types";

/**
 * GET /api/rules?scope=org
 * GET /api/rules?scope=project&projectId=p-billing
 * GET /api/rules?projectId=p-billing&includeOrg=1   (everything that applies to a project)
 */
export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope") as Scope | null;
  const projectId = url.searchParams.get("projectId");
  const topicId = url.searchParams.get("topicId");
  const includeOrg = url.searchParams.get("includeOrg") === "1";

  const rules = db()
    .rules.filter((r) => {
      if (topicId && r.topicId !== topicId) return false;
      if (scope === "org") return r.scope === "org";
      if (scope === "project") return r.scope === "project" && (!projectId || r.projectId === projectId);
      if (projectId) return r.projectId === projectId || (includeOrg && r.scope === "org");
      return true;
    })
    .sort((a, b) => b.priority - a.priority || a.number - b.number)
    .map(withStats);
  return ok(rules);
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
};

export async function POST(req: Request) {
  const input = await body<NewRule>(req);
  if (!input.text?.trim()) return bad("Write the rule first.");
  if (!input.topicId) return bad("Pick a topic.");
  const scope: Scope = input.scope === "project" ? "project" : "org";
  if (scope === "project" && !input.projectId) return bad("Pick the project this rule belongs to.");

  const d = db();
  const text = input.text.trim();
  const title = input.title?.trim() || text.split(/[.!?]/)[0].slice(0, 80);
  const appliesWhen = input.appliesWhen?.trim() || "";
  const priority = Math.min(10, Math.max(1, Math.round(input.priority ?? 5)));
  const now = new Date().toISOString();
  const source: RuleSource = input.source === "ai" ? "ai" : "as-written";
  const rule: Rule = {
    id: newId("r"),
    number: d.nextRuleNumber++,
    scope,
    projectId: scope === "project" ? input.projectId! : null,
    topicId: input.topicId,
    title,
    text,
    appliesWhen,
    priority,
    active: true,
    source,
    version: 1,
    versions: [
      { version: 1, title, text, appliesWhen, priority, source, editedBy: input.createdBy ?? "Unknown", editedAt: now, note: "Created." },
    ],
    createdBy: input.createdBy ?? "Unknown",
    updatedAt: now,
  };
  d.rules.push(rule);
  d.hints[rule.id] = deriveHint(rule);
  return ok(withStats(rule), 201);
}
