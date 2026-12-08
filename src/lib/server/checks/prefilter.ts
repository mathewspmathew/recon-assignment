import type { Rule } from "@/lib/types";
import type { RuleHint } from "../db/schema";

/**
 * Decides, in plain code, whether a prompt could touch any active rule, so the
 * prompt hook can skip the model for prompts like "rename this variable".
 *
 * The words come from the rules themselves: the trigger words a lead keeps on
 * each rule (written by "Apply with AI", editable), plus the keywords derived
 * from the rule text. Every doubt goes toward running the full check: a false
 * alarm costs a few seconds, a miss costs a broken rule. Only the prompt hook
 * uses this; recon_check and the action hook always run the full check.
 */
export type Prefilter =
  | { check: true; reason: "short" | "rule without words" }
  | { check: true; reason: "word"; word: string }
  | { check: false; reason: "no words" | "no rules" };

/** Words that mean a release or a data change, whatever the rules say. */
const ALWAYS = ["ship", "merge", "deploy", "release", "push", "publish", "go live", "production", "prod", "migrat", "drop", "delete", "truncate", "rollback", "revert"];

/** A follow-up this short ("yes go ahead") has no words to judge, so it gets the full check. */
const SHORT_WORDS = 3;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Plain words match at the start of a word, so "deploy" finds "deploying" but
 * "drop" doesn't find "backdrop". Anything with other characters (a path such as
 * "legal/", an identifier such as "sk_live") matches anywhere.
 */
function hits(text: string, word: string): boolean {
  const w = norm(word);
  if (!w) return false;
  if (/^[a-z0-9 '-]+$/.test(w)) return new RegExp(`(^|[^a-z0-9])${escape(w)}`).test(text);
  return text.includes(w);
}

const wordsOf = (hint: RuleHint | null) => [...(hint?.triggers ?? []), ...(hint?.keywords ?? [])].filter((w) => norm(w));

export function mightApply(rules: (Rule & { hints: RuleHint | null })[], prompt: string): Prefilter {
  if (!rules.length) return { check: false, reason: "no rules" };
  const text = norm(prompt);
  if (text.split(" ").filter(Boolean).length <= SHORT_WORDS) return { check: true, reason: "short" };
  if (rules.some((r) => wordsOf(r.hints).length === 0)) return { check: true, reason: "rule without words" };
  for (const word of [...rules.flatMap((r) => wordsOf(r.hints)), ...ALWAYS]) {
    if (hits(text, word)) return { check: true, reason: "word", word: norm(word) };
  }
  return { check: false, reason: "no words" };
}
