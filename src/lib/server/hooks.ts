import type { Check } from "@/lib/types";
import type { Caller } from "./auth";
import { redactSecrets } from "./checks/redact";
import { classifyAction } from "./checks/risky";
import { runCheck } from "./checks/run";
import { getDb } from "./db/client";
import { formatCheck } from "./mcp/tools";
import { listChecks, recordOutcome } from "./repo/checks";
import { logConnection } from "./repo/keys";

/** Claude Code hook replies. `{}` means "carry on". */
export type HookReply = Record<string, unknown>;

const WINDOW_MS = 30 * 60_000;

/** UserPromptSubmit: adds Recon's answer as context when a prompt conflicts. Never blocks. */
export async function promptHook(caller: Caller, body: { prompt?: unknown }): Promise<HookReply> {
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) return {};
  await logConnection(getDb(), { keyId: caller.keyId, tool: caller.tool, method: "hook:UserPromptSubmit" });
  const check = await runCheck({ userId: caller.userId, projectId: caller.projectId, prompt, tool: caller.tool });
  if (!check.matches.some((m) => m.status === "conflict")) return {};
  return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: `Recon (Northwind's rules) checked this request:\n\n${formatCheck(check)}` } };
}

const decide = (permissionDecision: "deny" | "ask", permissionDecisionReason: string): HookReply => ({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason },
});

/** Redacts every string in a tool input, so a later cut can't split a secret. */
function redactDeep(value: unknown): unknown {
  if (typeof value === "string") return redactSecrets(value);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v)]));
  return value;
}

/**
 * The check (if any) in which this caller recorded an override (which always has a reason at
 * priority 8+) in the last 30 minutes covering every stop-level rule. A recorded
 * "complied" doesn't lift a deny (spec: "no recorded override").
 */
async function coveringOverride(caller: Caller, check: Check): Promise<Check | null> {
  const needed = check.matches.filter((m) => m.status === "conflict" && m.priority >= 8).map((m) => m.ruleId);
  const recent = await listChecks(getDb(), { userId: caller.userId, projectId: caller.projectId, since: new Date(Date.now() - WINDOW_MS) });
  return (
    recent.find(
      (c) =>
      c.id !== check.id &&
      c.outcome === "overridden" &&
      Boolean(c.reason?.trim()) &&
        needed.every((id) => c.matches.some((m) => m.ruleId === id && m.status === "conflict")),
    ) ?? null
  );
}

/** PreToolUse: checks risky commands (push, merge, deploy, database writes) before they run. */
export async function actionHook(caller: Caller, body: { tool_name?: unknown; tool_input?: unknown }): Promise<HookReply> {
  const action = classifyAction(typeof body.tool_name === "string" ? body.tool_name : "", redactDeep(body.tool_input));
  if (!action) return {};
  let check: Check;
  try {
    await logConnection(getDb(), { keyId: caller.keyId, tool: caller.tool, method: "hook:PreToolUse" });
    check = await runCheck({ userId: caller.userId, projectId: caller.projectId, prompt: `About to ${action.kind}: ${action.summary}`, tool: caller.tool });
  } catch (e) {
    // A risky action Recon couldn't check goes to the user, never silently through.
    console.warn(`[recon] action hook check failed: ${e instanceof Error ? e.message : "unknown error"}`);
    return decide("ask", `Recon couldn't check this ${action.kind} against Northwind's rules. Ask the user before running it.`);
  }
  const conflicts = check.matches.filter((m) => m.status === "conflict");
  const firmest = conflicts[0];

  if (check.verdict === "block") {
    const rule = conflicts.find((m) => m.priority >= 10)!;
    return decide("deny", `Blocked by rule #${rule.ruleNumber} (priority 10). This can't be overridden; ask a lead to change the rule.`);
  }
  if (check.verdict === "stop") {
    const cover = await coveringOverride(caller, check).catch(() => null);
    if (cover) {
      // Log this action as covered by that override, so it doesn't stay pending.
      await recordOutcome(getDb(), check.id, "overridden", `Covered by the override on check ${cover.id}: ${cover.reason}`).catch(() => {});
      return {};
    }
    return decide(
      "deny",
      `Recon: this runs into rule #${firmest.ruleNumber} "${firmest.ruleTitle}" (priority ${firmest.priority}): ${firmest.quote} ` +
        `Either follow the rule, or ask the user for a reason and record an override with recon_record_outcome (check_id: ${check.id}), then try again.`,
    );
  }
  if (check.verdict === "warn") return decide("ask", `Recon: ${check.reply} (rule #${firmest.ruleNumber}, check_id: ${check.id})`);
  return {};
}
