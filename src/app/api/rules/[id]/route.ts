import { db, deriveHint, violationRows, withStats } from "@/lib/server/db";
import { bad, body, ok, type IdParams } from "@/lib/server/http";
import type { RuleSource } from "@/lib/types";

export async function GET(_req: Request, { params }: IdParams) {
  const { id } = await params;
  const rule = db().rules.find((r) => r.id === id);
  if (!rule) return bad("Rule not found.", 404);
  return ok({ rule: withStats(rule), violations: violationRows().filter((v) => v.ruleId === id) });
}

type Patch = {
  title?: string;
  text?: string;
  appliesWhen?: string;
  priority?: number;
  topicId?: string;
  active?: boolean;
  source?: RuleSource;
  editedBy?: string;
  note?: string;
};

/** Content changes create a new version; switching a rule on or off does not. */
export async function PATCH(req: Request, { params }: IdParams) {
  const { id } = await params;
  const patch = await body<Patch>(req);
  const d = db();
  const rule = d.rules.find((r) => r.id === id);
  if (!rule) return bad("Rule not found.", 404);

  if (typeof patch.active === "boolean") rule.active = patch.active;
  if (patch.topicId) rule.topicId = patch.topicId;

  const next = {
    title: patch.title?.trim() ?? rule.title,
    text: patch.text?.trim() ?? rule.text,
    appliesWhen: patch.appliesWhen?.trim() ?? rule.appliesWhen,
    priority: patch.priority !== undefined ? Math.min(10, Math.max(1, Math.round(patch.priority))) : rule.priority,
  };
  const changed =
    next.title !== rule.title || next.text !== rule.text || next.appliesWhen !== rule.appliesWhen || next.priority !== rule.priority;

  if (changed) {
    if (!next.text) return bad("A rule can't be empty.");
    const now = new Date().toISOString();
    const source = patch.source ?? rule.source;
    Object.assign(rule, next, { source, version: rule.version + 1, updatedAt: now });
    rule.versions.push({
      version: rule.version,
      ...next,
      source,
      editedBy: patch.editedBy ?? "Unknown",
      editedAt: now,
      note: patch.note?.trim() || "Edited.",
    });
    d.hints[rule.id] = { ...deriveHint(rule), ...(d.hints[rule.id] ?? {}) };
  }
  return ok(withStats(rule));
}
