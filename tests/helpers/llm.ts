import type { Llm } from "@/lib/server/llm";
import type { RawJudgement } from "@/lib/server/checks/prompt";

/** A fake model that reports the given rules as conflicts. */
export function conflictsLlm(ruleIds: string[], status: RawJudgement["status"] = "conflict"): Llm {
  return (async () => ({
    matches: ruleIds.map((rule_id) => ({ rule_id, status, why: `Conflicts with ${rule_id}.`, quote: "", question: "" })),
  })) as Llm;
}
