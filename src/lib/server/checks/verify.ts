import { bandOf } from "@/lib/priority";
import type { MatchedRule, Rule, Verdict } from "@/lib/types";
import { firstSentence } from "../db/seed-data";
import type { RawJudgement } from "./prompt";

export type VerifiedMatch = MatchedRule & { quoteVerified: boolean };

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const stripQuotes = (s: string) => s.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
/** The prompt escapes rule text, so the model may quote it escaped. */
const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/**
 * Checks every claim the model made against the database:
 * - unknown or inactive rule ids are dropped, and repeats are dropped
 * - a quote must appear in the rule text (ignoring whitespace and case), or it is
 *   replaced by the rule's first sentence and marked unverified
 * - number, title, version, scope and priority come from the rule, never the model
 */
export function verifyMatches(raw: RawJudgement[], rules: Rule[], projectNames: Map<string, string>): VerifiedMatch[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const out: VerifiedMatch[] = [];
  for (const j of raw) {
    const rule = byId.get(j.rule_id);
    if (!rule || seen.has(rule.id)) continue;
    seen.add(rule.id);
    const quote = stripQuotes(unescape(j.quote ?? "")).replace(/\s+/g, " ");
    const quoteVerified = quote.length >= 3 && squash(rule.text).includes(squash(quote));
    out.push({
      ruleId: rule.id,
      ruleNumber: rule.number,
      ruleTitle: rule.title,
      ruleVersion: rule.version,
      scope: rule.scope,
      projectName: rule.projectId ? (projectNames.get(rule.projectId) ?? null) : null,
      priority: rule.priority,
      status: j.status === "ok" || j.status === "unclear" ? j.status : "conflict",
      why: (j.why ?? "").trim().slice(0, 500) || "This rule applies to the request.",
      quote: quoteVerified ? quote : firstSentence(rule.text),
      quoteVerified,
    });
  }
  return out.sort(
    (a, b) => b.priority - a.priority || (a.scope === b.scope ? a.ruleNumber - b.ruleNumber : a.scope === "org" ? -1 : 1),
  );
}

/** The verdict is the band of the firmest conflict. Unclear and ok matches don't count. */
export function decideVerdict(matches: MatchedRule[]): Verdict {
  const top = Math.max(0, ...matches.filter((m) => m.status === "conflict").map((m) => m.priority));
  return top === 0 ? "clear" : bandOf(top);
}
