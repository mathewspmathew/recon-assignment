import { BANDS } from "@/lib/priority";
import type { Check, Outcome, Verdict } from "@/lib/types";
import type { Caller } from "../auth";
import { currentWeekday, findReusableCheck, runCheck } from "../checks/run";
import { getDb } from "../db/client";
import { getCheck, OutcomeError, recordOutcome } from "../repo/checks";
import { listRules, listTopics } from "../repo/rules";

export type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

export const SERVER_INSTRUCTIONS =
  "Before starting a task, call recon_check, unless your context already has Recon's answer for this request (it starts \"Recon checked this request\"). Always call it before merging, deploying or any other irreversible action, describing that action in `plan`. If it reports a conflict, do not proceed until the user follows the rule or gives a reason to override; then call recon_record_outcome. Never hide Recon's answer from the user.";

const VERDICT_LINE: Record<Verdict, string> = {
  clear: "Clear: nothing in Northwind's rules conflicts with this.",
  tip: "Tip: a low-priority rule applies. Mention it and carry on.",
  warn: "Warn: confirm with the user before going ahead.",
  stop: "Stop: don't go ahead until the user follows the rule or gives a reason to override.",
  block: "Blocked: a priority 10 rule forbids this. It can't be overridden; only a lead can change the rule.",
};

const text = (t: string, extra: Partial<ToolResult> = {}): ToolResult => ({ content: [{ type: "text", text: t }], ...extra });
const fail = (t: string) => text(t, { isError: true });

/** The text an AI tool shows the user. The hooks reuse it. */
export function formatCheck(check: Check): string {
  const conflicts = check.matches.filter((m) => m.status === "conflict");
  const lines = [VERDICT_LINE[check.verdict], "", check.reply];
  if (conflicts.length) {
    lines.push("", "Conflicting rules:");
    for (const m of conflicts) lines.push(`- #${m.ruleNumber} ${m.ruleTitle} (${m.scope}), priority ${m.priority}: ${m.quote}`);
  }
  if (check.questions.length) {
    lines.push("", "Questions for the user:");
    for (const q of check.questions) lines.push(`- ${q}`);
  }
  lines.push("", `check_id: ${check.id}`);
  return lines.join("\n");
}

/** The line that tells the AI (and the user) an earlier answer was returned, and for what. */
function reusedLine(check: Check): string {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(check.createdAt)) / 60_000));
  const asked = check.prompt.length > 200 ? `${check.prompt.slice(0, 200)}…` : check.prompt;
  return `Reused Recon's answer from ${minutes} min ago for "${asked}". Call recon_check without check_id if this task is different.`;
}

export async function reconCheck(caller: Caller, args: { task: string; plan?: string; check_id?: string }): Promise<ToolResult> {
  const task = (args.task ?? "").trim();
  if (!task) return fail("Describe the task in `task`.");
  const plan = args.plan?.trim();
  const prompt = plan ? `${task}\n\nPlan: ${plan}` : task;
  try {
    // An earlier answer for this request is reused only when nothing new is described:
    // a plan (a merge, a deploy) is new information and always gets a fresh check.
    const earlier =
      args.check_id?.trim() && !plan
        ? await findReusableCheck(getDb(), { userId: caller.userId, projectId: caller.projectId, weekday: currentWeekday(), checkId: args.check_id.trim() })
        : null;
    const check = earlier ?? (await runCheck({ userId: caller.userId, projectId: caller.projectId, prompt, tool: caller.tool }));
    const body = formatCheck(check);
    return text(check.reused ? `${reusedLine(check)}\n\n${body}` : body, {
      structuredContent: {
        check_id: check.id,
        verdict: check.verdict,
        conflicts: check.matches
          .filter((m) => m.status === "conflict")
          .map((m) => ({ rule: m.ruleNumber, title: m.ruleTitle, scope: m.scope, priority: m.priority, quote: m.quote })),
        questions: check.questions,
        ...(check.reused ? { reused: true } : {}),
      },
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The check failed.");
  }
}

export async function reconRecordOutcome(
  caller: Caller,
  args: { check_id: string; outcome: "complied" | "overridden"; reason?: string },
): Promise<ToolResult> {
  const db = getDb();
  const check = await getCheck(db, args.check_id ?? "");
  // Someone else's check looks exactly like a missing one.
  if (!check || check.userId !== caller.userId || check.projectId !== caller.projectId) return fail("No check with that check_id for this key.");
  try {
    const saved = await recordOutcome(db, check.id, args.outcome as Outcome, args.reason);
    return text(
      saved.outcome === "overridden"
        ? `Recorded: overridden, with the reason "${saved.reason ?? ""}". The override is logged in Recon's violations log.`
        : "Recorded: the user is following the rule.",
      { structuredContent: { check_id: saved.id, outcome: saved.outcome } },
    );
  } catch (e) {
    if (e instanceof OutcomeError) return fail(e.message);
    throw e;
  }
}

export async function reconListRules(caller: Caller, args: { topic?: string }): Promise<ToolResult> {
  const db = getDb();
  let topicId: string | undefined;
  if (args.topic?.trim()) {
    const want = args.topic.trim().toLowerCase();
    const topic = (await listTopics(db)).find((t) => t.id.toLowerCase() === want || t.name.toLowerCase() === want);
    if (!topic) return fail(`No topic called "${args.topic}".`);
    topicId = topic.id;
  }
  const rules = (await listRules(db, { projectId: caller.projectId, includeOrg: true, topicId })).filter((r) => r.active);
  if (!rules.length) return text("No active rules apply here.");
  const lines = rules.map(
    (r) =>
      `#${r.number} ${r.title} (${r.scope === "org" ? "org" : `project: ${r.projectName}`}), priority ${r.priority} · ${BANDS[r.priority >= 10 ? "block" : r.priority >= 8 ? "stop" : r.priority >= 4 ? "warn" : "tip"].label}\n  Applies when: ${r.appliesWhen}\n  ${r.text}`,
  );
  return text(lines.join("\n\n"), { structuredContent: { rules: rules.map((r) => ({ number: r.number, title: r.title, scope: r.scope, priority: r.priority, topic: r.topicName })) } });
}
