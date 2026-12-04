import type { RuleDraft, Scope } from "@/lib/types";
import { getDb, type Db } from "./db/client";
import { rules } from "./db/schema";

/**
 * Preview drafter for "Apply with AI". It tidies the text and proposes an
 * Applies-when line from the topic. The backend phase swaps this for one LLM
 * call that returns the same RuleDraft shape.
 */
const WHEN_BY_TOPIC: Record<string, string> = {
  "t-releases": "Someone is about to merge, deploy or release a change.",
  "t-money": "The work touches charges, refunds, checkout, pricing or billing.",
  "t-security": "The work handles credentials, access or customer data.",
  "t-comms": "Someone is writing something a customer will read.",
  "t-data": "The work changes a database table, an export or stored customer data.",
};

function sentence(s: string) {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return t;
  const cap = t[0].toUpperCase() + t.slice(1);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
}

export async function draftRule(
  input: { raw: string; topicId: string; scope: Scope; projectId: string | null },
  db: Db = getDb(),
): Promise<RuleDraft> {
  const raw = input.raw.trim();
  const text = sentence(
    raw
      .replace(/\bdont\b/gi, "don't")
      .replace(/\bcant\b/gi, "can't")
      .replace(/\bwont\b/gi, "won't")
      .replace(/\bdb\b/gi, "database")
      .replace(/\boncall\b/gi, "on-call")
      .replace(/\bpls\b|\bplease\b/gi, "")
      .replace(/\bu\b/gi, "you"),
  );
  const first = text.split(/[.,;]/)[0];
  const title = first.length > 70 ? `${first.slice(0, 67).trim()}…` : first;

  const fridayish = /friday/i.test(raw);
  const appliesWhen = fridayish
    ? "Someone is about to merge to main, deploy or release, and it is Friday."
    : (WHEN_BY_TOPIC[input.topicId] ?? "The work is related to this topic.");

  const warnings: string[] = [];
  if (raw.split(/\s+/).length < 6) warnings.push("This is short. Say who it applies to, when, or why, so the AI can match it reliably.");
  const hasReason = /\b(because|so that|so|since|otherwise|as)\b|,\s*(we|it|they|this)\b/i.test(raw);
  if (/\b(always|never)\b/i.test(raw) && !hasReason)
    warnings.push("Add the reason. People follow a rule more readily when they know why it exists.");

  const words = new Set(raw.toLowerCase().split(/\W+/).filter((w) => w.length > 4));
  const existing = await db.select({ number: rules.number, title: rules.title, scope: rules.scope, projectId: rules.projectId }).from(rules);
  for (const r of existing.sort((a, b) => a.number - b.number)) {
    if (r.scope === "project" && input.scope === "project" && r.projectId !== input.projectId) continue;
    const overlap = r.title.toLowerCase().split(/\W+/).filter((w) => w.length > 4 && words.has(w));
    if (overlap.length >= 2) warnings.push(`Overlaps with rule #${r.number}, "${r.title}". Check they don't contradict each other.`);
  }

  const strong = /\b(never|must|always|no )\b/i.test(raw);
  return {
    title,
    text,
    appliesWhen,
    suggestedPriority: fridayish ? 9 : strong ? 7 : 4,
    warnings: warnings.slice(0, 3),
  };
}
