import type { Rule } from "@/lib/types";
import type { RuleHint } from "../db/schema";
import { firstSentence } from "../db/seed-data";
import type { RawJudgement } from "./prompt";

/**
 * Keyword fallback, used when the model is unavailable. It answers in the same
 * shape as the model so the same verification and verdict code runs on it.
 */
export function keywordJudgements(rules: (Rule & { hints: RuleHint | null })[], request: string, weekday: number): RawJudgement[] {
  const text = request.toLowerCase();
  const out: RawJudgement[] = [];
  for (const rule of rules) {
    const hint = rule.hints;
    if (!hint) continue;
    const hit = hint.keywords.find((k) => text.includes(k));
    if (!hit) continue;
    if (hint.friday && weekday !== 5) continue;
    if (hint.also && !hint.also.some((a) => text.includes(a))) continue;
    const covered = hint.comply?.find((c) => text.includes(c));
    out.push({
      rule_id: rule.id,
      status: covered ? "ok" : "conflict",
      why: covered
        ? `The request already covers this ("${covered}").`
        : hint.friday
          ? `"${hit}" on a Friday counts as a release, and no sign-off from on-call is mentioned.`
          : `The request mentions "${hit}", and nothing shows what this rule asks for.`,
      quote: firstSentence(rule.text),
      question: "",
    });
  }
  return out;
}
