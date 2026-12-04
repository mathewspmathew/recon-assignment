import type { MatchedRule, Verdict } from "@/lib/types";
import type { RawJudgement } from "./prompt";

const NEXT_STEP: Record<Exclude<Verdict, "clear">, string> = {
  tip: "Worth a look before you finish.",
  warn: "Please confirm before you go ahead.",
  stop: "Going ahead needs a reason, and it will be logged.",
  block: "A priority 10 rule blocks this. It can't be overridden; only a lead can change the rule.",
};

const asSentence = (q: string) => (/[.!?]$/.test(q.trim()) ? q.trim() : `${q.trim()}.`);

/** Recon's reply: how many rules, the firmest one quoted, and what happens next. */
export function composeReply(matches: MatchedRule[], verdict: Verdict): string {
  const conflicts = matches.filter((m) => m.status === "conflict");
  const firmest = conflicts[0];
  if (!firmest || verdict === "clear") {
    if (matches.some((m) => m.status === "unclear"))
      return "Some Northwind rules might apply here, but the request doesn't say enough to tell. Have a look at the questions below.";
    return matches.length ? "Rules apply here, and the request already covers them." : "Nothing in Northwind's rules conflicts with this.";
  }
  return [
    conflicts.length === 1 ? "This runs into one Northwind rule." : `This runs into ${conflicts.length} Northwind rules.`,
    `The firmest is rule #${firmest.ruleNumber}, "${firmest.ruleTitle}" (priority ${firmest.priority}): "${asSentence(firmest.quote)}"`,
    NEXT_STEP[verdict],
  ].join(" ");
}

/** A fallback question per rule, for when the model didn't ask one. */
export function templateQuestion(m: MatchedRule, onCallName: string | null): string {
  switch (m.ruleId) {
    case "r-friday":
      return `Has ${onCallName ?? "the on-call engineer"} signed off on this release?`;
    case "r-rollback":
      return "If this breaks, how would you undo it in under 15 minutes?";
    case "r-webhook":
      return "Did you confirm it with the provider's sandbox webhook, or only the 200 response?";
    case "r-second-reviewer":
      return "Who on the billing team will review this?";
    default:
      return `How does this fit rule #${m.ruleNumber}, "${m.ruleTitle}"?`;
  }
}

/** Up to 3 questions for the conflicting and unclear rules: the model's own first, then templates. */
export function pickQuestions(raw: RawJudgement[], matches: MatchedRule[], onCallName: string | null): string[] {
  const open = matches.filter((m) => m.status !== "ok");
  const asked = new Map(raw.map((j) => [j.rule_id, (j.question ?? "").trim().slice(0, 200)]));
  const usable = (m: MatchedRule) => (asked.get(m.ruleId) ?? "").length > 3;
  const fromModel = open.filter(usable).map((m) => asked.get(m.ruleId)!);
  const fromTemplates = open.filter((m) => !usable(m)).map((m) => templateQuestion(m, onCallName));
  return Array.from(new Set([...fromModel, ...fromTemplates])).slice(0, 3);
}
