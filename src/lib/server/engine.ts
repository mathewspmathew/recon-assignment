import { bandOf } from "@/lib/priority";
import type { Check, MatchedRule, Tool } from "@/lib/types";
import { db, newId } from "./db";

/**
 * Preview check engine: keyword matching so the UI can be built and demoed.
 * The backend phase replaces match + judge with LLM calls (structured JSON),
 * keeping the same input and output shape.
 */
export interface RunCheckInput {
  userId: string;
  projectId: string;
  prompt: string;
  tool: Tool;
  /** 0 = Sunday … 5 = Friday. Defaults to today. */
  weekday?: number;
}

export function runCheck(input: RunCheckInput): Check {
  const d = db();
  const user = d.members.find((m) => m.id === input.userId);
  const project = d.projects.find((p) => p.id === input.projectId);
  if (!user || !project) throw new Error("Unknown user or project.");

  const weekday = input.weekday ?? new Date().getDay();
  const text = input.prompt.toLowerCase();
  const onCall = d.members.find((m) => m.onCall);

  const candidates = d.rules.filter(
    (r) => r.active && (r.scope === "org" || r.projectId === input.projectId),
  );

  const matches: MatchedRule[] = [];
  for (const rule of candidates) {
    const hint = d.hints[rule.id];
    if (!hint) continue;
    const hit = hint.keywords.find((k) => text.includes(k));
    if (!hit) continue;
    if (hint.friday && weekday !== 5) continue;
    if (hint.also && !hint.also.some((a) => text.includes(a))) continue;
    const complied = hint.comply?.some((c) => text.includes(c)) ?? false;
    matches.push({
      ruleId: rule.id,
      ruleNumber: rule.number,
      ruleTitle: rule.title,
      ruleVersion: rule.version,
      scope: rule.scope,
      projectName: rule.projectId ? (d.projects.find((p) => p.id === rule.projectId)?.name ?? null) : null,
      priority: rule.priority,
      status: complied ? "ok" : "conflict",
      why: complied
        ? `The request already covers this ("${hint.comply!.find((c) => text.includes(c))}").`
        : hint.friday
          ? `"${hit}" on a Friday counts as a release, and no sign-off from on-call is mentioned.`
          : `The request mentions "${hit}", and nothing shows what this rule asks for.`,
      quote: rule.text.split(". ")[0].replace(/\.$/, "") + ".",
    });
  }

  matches.sort((a, b) => b.priority - a.priority || (a.scope === "org" ? -1 : 1));
  const conflicts = matches.filter((m) => m.status === "conflict");
  const top = Math.max(0, ...conflicts.map((m) => m.priority));
  const verdict = top === 0 ? "clear" : bandOf(top);

  const questions: string[] = [];
  for (const m of conflicts) {
    if (m.ruleId === "r-friday") questions.push(`Has ${onCall?.name ?? "the on-call engineer"} signed off on this release?`);
    else if (m.ruleId === "r-rollback") questions.push("If this breaks, how would you undo it in under 15 minutes?");
    else if (m.ruleId === "r-webhook") questions.push("Did you confirm it with the provider's sandbox webhook, or only the 200 response?");
    else if (m.ruleId === "r-second-reviewer") questions.push("Who on the billing team will review this?");
    else questions.push(`How does this fit rule #${m.ruleNumber}, "${m.ruleTitle}"?`);
  }

  const firmest = conflicts[0];
  const reply = firmest
    ? [
        conflicts.length === 1
          ? "This runs into one Northwind rule."
          : `This runs into ${conflicts.length} Northwind rules.`,
        `The firmest is rule #${firmest.ruleNumber}, priority ${firmest.priority}: ${firmest.quote}`,
        verdict === "block"
          ? "A priority 10 rule blocks this. It can't be overridden; only a lead can change the rule."
          : verdict === "stop"
          ? "Going ahead needs a reason, and it will be logged."
          : verdict === "warn"
            ? "Please confirm before you go ahead."
            : "Worth a look before you finish.",
      ].join(" ")
    : matches.length
      ? "Rules apply here, and the request already covers them."
      : "Nothing in Northwind's rules conflicts with this.";

  const check: Check = {
    id: newId("c"),
    createdAt: new Date().toISOString(),
    userId: user.id,
    userName: user.name,
    projectId: project.id,
    projectName: project.name,
    tool: input.tool,
    prompt: input.prompt,
    matches,
    verdict,
    reply,
    questions: questions.slice(0, 3),
    outcome: conflicts.length ? "pending" : "complied",
    reason: null,
  };
  d.checks.unshift(check);
  return check;
}
