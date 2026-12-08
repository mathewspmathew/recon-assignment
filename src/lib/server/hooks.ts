import type { Check } from "@/lib/types";
import type { Caller } from "./auth";
import { redactSecrets } from "./checks/redact";
import { mightApply } from "./checks/prefilter";
import { classifyAction } from "./checks/risky";
import { runCheck } from "./checks/run";
import { getDb } from "./db/client";
import { formatCheck } from "./mcp/tools";
import { listChecks, recordOutcome } from "./repo/checks";
import { logConnection } from "./repo/keys";
import { activeRulesFor } from "./repo/rules";

/** Claude Code hook replies. `{}` means "carry on". */
export type HookReply = Record<string, unknown>;

const WINDOW_MS = 30 * 60_000;

const promptContext = (additionalContext: string): HookReply => ({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext } });

/**
 * Blocks an editor or the client adds around what the person typed (the VS Code
 * extension sends the open file, the selection and browser instructions inside
 * the prompt). Left in, they hide a short message like "hi" from the check.
 */
const CLIENT_BLOCKS = /<(ide_[a-z_]+|browser_instruction|system-reminder)\b[^>]*>[\s\S]*?<\/\1>/g;

/** The person's own words: the prompt without the client's added blocks. */
export const ownWords = (prompt: string) => prompt.replace(CLIENT_BLOCKS, "").trim();

const NO_RULE_WORDS =
  "Recon checked this request: none of Northwind's rules mention anything in it, so no rule applies. Call recon_check before merging, deploying or anything hard to undo.";

/**
 * UserPromptSubmit: checks the prompt and puts Recon's answer in the AI's
 * context, clear or not, so the AI needn't call recon_check for the same
 * request. Prompts that share no words with any rule skip the model. Never blocks.
 */
export async function promptHook(caller: Caller, body: { prompt?: unknown }): Promise<HookReply> {
  const prompt = typeof body.prompt === "string" ? ownWords(body.prompt) : "";
  if (!prompt) return {};
  const db = getDb();
  await logConnection(db, { keyId: caller.keyId, tool: caller.tool, method: "hook:UserPromptSubmit" });
  // Decided on the raw prompt, like the action hook: redaction can only remove words.
  if (!mightApply(await activeRulesFor(db, caller.projectId), prompt).check) return promptContext(NO_RULE_WORDS);
  const check = await runCheck({ userId: caller.userId, projectId: caller.projectId, prompt, tool: caller.tool });
  return promptContext(
    `Recon checked this request against Northwind's rules:\n\n${formatCheck(check)}\n\n` +
      `Before merging, deploying or anything hard to undo, call recon_check and describe that step in plan.`,
  );
}

const decide = (permissionDecision: "deny" | "ask", permissionDecisionReason: string): HookReply => ({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason },
});

/** Redacts every string in a tool input in full (no cut), so a later cut can't split a secret. */
function redactDeep(value: unknown): unknown {
  if (typeof value === "string") return redactSecrets(value, Infinity);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v)]));
  return value;
}

/** The strings inside a tool input, joined: the command for Bash, the arguments for an MCP tool. */
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(" ");
  if (value && typeof value === "object") return Object.values(value).map(textOf).filter(Boolean).join(" ");
  return "";
}

/**
 * The check (if any) in which this caller decided, in the last 30 minutes, on
 * every stop-level rule: followed it ("complied") or overrode it with a reason.
 * Checks a hook settled as covered don't count, so the window can't extend itself.
 */
async function coveringDecision(caller: Caller, check: Check): Promise<Check | null> {
  const needed = check.matches.filter((m) => m.status === "conflict" && m.priority >= 8).map((m) => m.ruleId);
  const recent = await listChecks(getDb(), {
    userId: caller.userId,
    projectId: caller.projectId,
    since: new Date(Date.now() - WINDOW_MS),
    excludeCovered: true,
  });
  return (
    recent.find(
      (c) =>
        c.id !== check.id &&
        (c.outcome === "complied" || (c.outcome === "overridden" && Boolean(c.reason?.trim()))) &&
        needed.every((id) => c.matches.some((m) => m.ruleId === id && m.status === "conflict")),
    ) ?? null
  );
}

/** PreToolUse with no or an unknown key: a risky action goes to the user rather than silently through. */
export function actionHookWithoutKey(body: { tool_name?: unknown; tool_input?: unknown }): HookReply {
  const action = classifyAction(typeof body.tool_name === "string" ? body.tool_name : "", body.tool_input);
  if (!action) return {};
  return decide("ask", `Recon couldn't check this ${action.kind}: the Recon key is missing or invalid (set RECON_KEY). Ask the user before running it.`);
}

/** PreToolUse: checks risky commands (push, merge, deploy, database writes) before they run. */
export async function actionHook(caller: Caller, body: { tool_name?: unknown; tool_input?: unknown }): Promise<HookReply> {
  const toolName = typeof body.tool_name === "string" ? body.tool_name : "";
  // Decide on the raw input (redaction or a cut could hide the risky part); only redacted text goes on.
  const raw = classifyAction(toolName, body.tool_input);
  if (!raw) return {};
  // If redaction hid the risky part, fall back to the start of the redacted input: never window raw text.
  const redacted = redactDeep(body.tool_input);
  const summary = classifyAction(toolName, redacted)?.summary ?? textOf(redacted).slice(0, 500);

  let check: Check;
  try {
    await logConnection(getDb(), { keyId: caller.keyId, tool: caller.tool, method: "hook:PreToolUse" });
    // The last gate before a push, merge, deploy or database write: always a full check.
    check = await runCheck({ userId: caller.userId, projectId: caller.projectId, prompt: `About to ${raw.kind}: ${summary}`, tool: caller.tool });
  } catch (e) {
    // A risky action Recon couldn't check goes to the user, never silently through.
    console.warn(`[recon] action hook check failed: ${e instanceof Error ? e.message : "unknown error"}`);
    return decide("ask", `Recon couldn't check this ${raw.kind} against Northwind's rules. Ask the user before running it.`);
  }
  const conflicts = check.matches.filter((m) => m.status === "conflict");
  const firmest = conflicts[0];

  if (check.verdict === "block") {
    const rule = conflicts.find((m) => m.priority >= 10)!;
    return decide("deny", `Blocked by rule #${rule.ruleNumber} (priority 10). This can't be overridden; ask a lead to change the rule.`);
  }
  if (check.verdict === "stop") {
    const cover = await coveringDecision(caller, check).catch(() => null);
    if (cover) {
      // Log this action as covered by that decision, so it doesn't stay pending.
      const reason = cover.outcome === "overridden" ? `Covered by the override on check ${cover.id}: ${cover.reason}` : null;
      await recordOutcome(getDb(), check.id, cover.outcome, reason, { coveredBy: cover.id }).catch(() => {});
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
