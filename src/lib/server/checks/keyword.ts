import { bandOf } from "@/lib/priority";
import type { Check, MatchedRule, RunCheckInput } from "@/lib/types";
import { getDb, type Db } from "../db/client";
import { newId } from "../db/ids";
import { firstSentence } from "../db/seed-data";
import { insertCheck } from "../repo/checks";
import { getProject, listMembers, onCallMember } from "../repo/org";
import { activeRulesFor } from "../repo/rules";

/**
 * Keyword check engine: the UI phase's matcher, now reading rules from
 * Postgres. Task 5 turns it into the fallback for the LLM engine.
 */
export async function runCheck(input: RunCheckInput, db: Db = getDb()): Promise<Check> {
  const started = Date.now();
  const [members, project, onCall, candidates] = await Promise.all([
    listMembers(db),
    getProject(db, input.projectId),
    onCallMember(db),
    activeRulesFor(db, input.projectId),
  ]);
  const user = members.find((m) => m.id === input.userId);
  if (!user || !project) throw new Error("Unknown user or project.");

  const weekday = input.weekday ?? new Date().getDay();
  const text = input.prompt.toLowerCase();
  const projectNames = new Map([[project.id, project.name]]);

  const matches: MatchedRule[] = [];
  for (const rule of candidates) {
    const hint = rule.hints;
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
      projectName: rule.projectId ? (projectNames.get(rule.projectId) ?? null) : null,
      priority: rule.priority,
      status: complied ? "ok" : "conflict",
      why: complied
        ? `The request already covers this ("${hint.comply!.find((c) => text.includes(c))}").`
        : hint.friday
          ? `"${hit}" on a Friday counts as a release, and no sign-off from on-call is mentioned.`
          : `The request mentions "${hit}", and nothing shows what this rule asks for.`,
      quote: firstSentence(rule.text),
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
        conflicts.length === 1 ? "This runs into one Northwind rule." : `This runs into ${conflicts.length} Northwind rules.`,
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
  await insertCheck(db, { ...check, engine: "keywords", latencyMs: Date.now() - started });
  return check;
}
