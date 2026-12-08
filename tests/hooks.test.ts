import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as actionHook } from "@/app/api/hooks/action/route";
import { POST as promptHook } from "@/app/api/hooks/prompt/route";
import { runCheck } from "@/lib/server/checks/run";
import { setDbForTests, type Db } from "@/lib/server/db/client";
import { checks } from "@/lib/server/db/schema";
import { DEMO_KEYS } from "@/lib/server/db/seed-data";
import { setLlmForTests } from "@/lib/server/llm";
import { listChecks, recordOutcome } from "@/lib/server/repo/checks";
import { createRule } from "@/lib/server/repo/rules";
import { actionHook as actionHookLogic } from "@/lib/server/hooks";
import { createTestDb } from "./helpers/db";
import { conflictsLlm } from "./helpers/llm";

const KEY = DEMO_KEYS[0].secret; // Maya, billing
const maya = { userId: "u-maya", projectId: "p-billing", tool: "Claude Code" as const };

function hook(handler: (req: Request) => Promise<Response>, body: unknown, key: string | null = KEY) {
  return handler(
    new Request("http://localhost:3000/api/hooks/x", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "claude-code/2.1.336", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
}
const bash = (command: string) => ({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } });

let db: Db;
beforeEach(async () => {
  // Only Date is faked: the tests talk to the Neon test database over the network.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T10:00:00Z")); // a Friday
  db = await createTestDb();
  setDbForTests(db);
});
afterEach(() => {
  vi.useRealTimers();
  setLlmForTests(null);
});
afterAll(() => setDbForTests(null));

describe("prompt hook (UserPromptSubmit)", () => {
  it("skips the model when no rule's words appear, and tells the AI so", async () => {
    const llm = vi.fn(conflictsLlm(["r-friday"]));
    setLlmForTests(llm as never);
    const before = await db.$count(checks);
    const res = await hook(promptHook, { hook_event_name: "UserPromptSubmit", prompt: "Summarise yesterday's error logs" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(llm).not.toHaveBeenCalled();
    expect(await db.$count(checks)).toBe(before);
    expect(body.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(body.hookSpecificOutput.additionalContext).toContain("Recon checked this request");
    expect(body.hookSpecificOutput.additionalContext).toContain("before merging, deploying");
  });

  it("a clear check still tells the AI, with its check_id, so it needn't call recon_check again", async () => {
    setLlmForTests(conflictsLlm([]));
    const body = await (await hook(promptHook, { hook_event_name: "UserPromptSubmit", prompt: "deploy the docs site" })).json();
    expect(body.hookSpecificOutput.additionalContext).toMatch(/^Recon checked this request/);
    expect(body.hookSpecificOutput.additionalContext).toContain("Clear");
    expect(body.hookSpecificOutput.additionalContext).toMatch(/check_id: c-/);
  });

  it("judges only the person's words, not the blocks an editor wraps around them", async () => {
    setLlmForTests(conflictsLlm([]));
    const prompt =
      "<ide_opened_file>The user opened the file /repo/.claude/settings.json in the IDE.</ide_opened_file>\n" +
      "<ide_selection>The user selected line 4: const total = 0;</ide_selection>\n" +
      "<browser_instruction># Browser automation\nYou have access to browser tools. Deploy nothing.</browser_instruction>\n" +
      "<system-reminder>Some reminder.</system-reminder>\nhi";
    const body = await (await hook(promptHook, { hook_event_name: "UserPromptSubmit", prompt })).json();
    expect(body.hookSpecificOutput.additionalContext).toMatch(/^Recon checked this request against/);
    const [latest] = await listChecks(db, { userId: "u-maya", limit: 1 });
    expect(latest.prompt).toBe("hi");
  });

  it("does nothing when only editor blocks were sent", async () => {
    const llm = vi.fn(conflictsLlm(["r-friday"]));
    setLlmForTests(llm as never);
    const prompt = "<ide_opened_file>The user opened the file /repo/a.ts in the IDE.</ide_opened_file>";
    expect(await (await hook(promptHook, { hook_event_name: "UserPromptSubmit", prompt })).json()).toEqual({});
    expect(llm).not.toHaveBeenCalled();
  });

  it("prompt hook returns additionalContext naming rule #1 on Friday", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const res = await hook(promptHook, { hook_event_name: "UserPromptSubmit", prompt: "ship my billing fix" });
    const body = await res.json();
    expect(body.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(body.hookSpecificOutput.additionalContext).toContain("#1 Friday releases need on-call sign-off");
    expect(body.hookSpecificOutput.additionalContext).toContain("check_id:");
    expect(body.decision).toBeUndefined();
  });
});

describe("action hook (PreToolUse)", () => {
  it("action hook ignores 'npm test'", async () => {
    const llm = vi.fn(conflictsLlm(["r-friday"]));
    setLlmForTests(llm as never);
    const before = await db.$count(checks);
    const res = await hook(actionHook, bash("npm test"));
    expect(await res.json()).toEqual({});
    expect(llm).not.toHaveBeenCalled();
    expect(await db.$count(checks)).toBe(before);
  });

  it("never reuses an earlier answer: every risky command gets a full check", async () => {
    const llm = vi.fn(conflictsLlm(["r-friday"]));
    setLlmForTests(llm as never);
    const first = await (await hook(actionHook, bash("git push origin main"))).json();
    const again = await (await hook(actionHook, bash("git push origin main"))).json();
    expect(llm).toHaveBeenCalledTimes(2);
    expect(first.hookSpecificOutput.permissionDecisionReason).not.toBe(again.hookSpecificOutput.permissionDecisionReason);
  });

  it("action hook denies 'git push origin main' on Friday with no outcome recorded", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const body = await (await hook(actionHook, bash("git push origin main"))).json();
    expect(body.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });
    expect(body.hookSpecificOutput.permissionDecisionReason).toContain("rule #1");
    expect(body.hookSpecificOutput.permissionDecisionReason).toContain("recon_record_outcome");
  });

  it("action hook allows the push after an override was recorded for rule #1 in the last 30 min", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const earlier = await runCheck({ ...maya, prompt: "ship my billing fix" });
    await recordOutcome(db, earlier.id, "overridden", "Priya approved in #oncall.");
    const body = await (await hook(actionHook, bash("git push origin main"))).json();
    expect(body).toEqual({});
  });

  it("a recorded 'complied' lifts the deny too (user decision)", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const earlier = await runCheck({ ...maya, prompt: "ship my billing fix" });
    await recordOutcome(db, earlier.id, "complied");
    vi.setSystemTime(new Date("2026-12-04T10:05:00Z"));
    expect(await (await hook(actionHook, bash("git push origin main"))).json()).toEqual({});
    const [latest] = await listChecks(db, { userId: "u-maya", limit: 1 });
    expect(latest.outcome).toBe("complied");
  });

  it("a hook-recorded 'covered' outcome doesn't extend the 30-minute window", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const earlier = await runCheck({ ...maya, prompt: "ship my billing fix" });
    await recordOutcome(db, earlier.id, "overridden", "Priya approved in #oncall.");
    vi.setSystemTime(new Date("2026-12-04T10:20:00Z"));
    expect(await (await hook(actionHook, bash("git push origin main"))).json()).toEqual({});
    vi.setSystemTime(new Date("2026-12-04T10:40:00Z"));
    const body = await (await hook(actionHook, bash("git push origin main"))).json();
    expect(body.hookSpecificOutput.permissionDecision).toBe("deny");
  });

  it("classifies the raw command: redaction can't hide a git push", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const hidden = await (await hook(actionHook, bash('export PASSWORD="x; git push origin main'))).json();
    expect(hidden.hookSpecificOutput.permissionDecision).toBe("deny");
    const late = await (await hook(actionHook, bash(`echo ${"a".repeat(21_000)} && git push origin main`))).json();
    expect(late.hookSpecificOutput.permissionDecision).toBe("deny");
  });

  it("asks the user instead of failing open when the check itself fails", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const reply = await actionHookLogic({ keyId: "k-1", userId: "u-maya", projectId: "p-gone", tool: "Claude Code" }, bash("git push origin main"));
    expect(reply).toMatchObject({ hookSpecificOutput: { permissionDecision: "ask" } });
    expect(JSON.stringify(reply)).toContain("couldn't check");
  });

  it("a push let through by a recent override is logged as covered by it, not left pending", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const earlier = await runCheck({ ...maya, prompt: "ship my billing fix" });
    await recordOutcome(db, earlier.id, "overridden", "Priya approved in #oncall.");
    vi.setSystemTime(new Date("2026-12-04T10:05:00Z"));
    expect(await (await hook(actionHook, bash("git push origin main"))).json()).toEqual({});
    const [latest] = await listChecks(db, { userId: "u-maya", limit: 1 });
    expect(latest.id).not.toBe(earlier.id);
    expect(latest.outcome).toBe("overridden");
    expect(latest.reason).toContain(earlier.id);
    expect(latest.reason).toContain("Priya approved in #oncall.");
  });

  it("never sends or stores a secret split by the 500-character cut", async () => {
    let seen = "";
    setLlmForTests((async (req: { user: string }) => {
      seen = req.user;
      return { matches: [] };
    }) as never);
    const head = `psql -c "DELETE FROM sessions" ${"a".repeat(440)} postgresql://owner:`;
    const command = `${head.slice(0, 495 - "postgresql://owner:".length)}postgresql://owner:npg_S3cretValue99@host/db`;
    await hook(actionHook, bash(command));
    expect(seen).not.toContain("npg_S");
    const [latest] = await listChecks(db, { userId: "u-maya", limit: 1 });
    expect(latest.prompt).not.toContain("npg_S");
  });

  it("never leaks a secret when redaction hides the risky part of the command", async () => {
    let seen = "";
    setLlmForTests((async (req: { user: string }) => {
      seen = req.user;
      return { matches: [] };
    }) as never);
    await hook(actionHook, bash(`export TOKEN="${"S3cr".repeat(200)}; git push origin main`));
    expect(seen).toContain("About to push");
    expect(seen).not.toContain("S3crS3cr");
    const [latest] = await listChecks(db, { userId: "u-maya", limit: 1 });
    expect(latest.prompt).not.toContain("S3crS3cr");
  });

  it("an override older than 30 minutes doesn't count", async () => {
    setLlmForTests(conflictsLlm(["r-friday"]));
    const earlier = await runCheck({ ...maya, prompt: "ship my billing fix" });
    await recordOutcome(db, earlier.id, "overridden", "Priya approved in #oncall.");
    vi.setSystemTime(new Date("2026-12-04T10:31:00Z"));
    const body = await (await hook(actionHook, bash("git push origin main"))).json();
    expect(body.hookSpecificOutput.permissionDecision).toBe("deny");
  });

  it("action hook still denies a priority-10 conflict even with a recent recorded outcome", async () => {
    setLlmForTests(conflictsLlm(["r-prod-data"]));
    const earlier = await runCheck({ ...maya, prompt: "pull the production customers table" });
    await recordOutcome(db, earlier.id, "complied");
    const body = await (await hook(actionHook, bash("pg_dump prod > customers.sql && git push"))).json();
    expect(body.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(body.hookSpecificOutput.permissionDecisionReason).toBe(
      "Blocked by rule #5 (priority 10). This can't be overridden; ask a lead to change the rule.",
    );
  });

  it("action hook denies 'psql -c \"DROP TABLE invoices\"' when a priority-10 rule conflicts", async () => {
    const rule = await createRule(db, {
      scope: "org",
      projectId: null,
      topicId: "t-data",
      title: "Never drop production tables",
      text: "Never drop a production table. Archive it instead.",
      appliesWhen: "Someone is about to drop or truncate a database table.",
      priority: 10,
      source: "as-written",
      createdBy: "Arjun Rao",
    });
    let seenRequest = "";
    setLlmForTests((async (req: { user: string }) => {
      seenRequest = req.user;
      return { matches: [{ rule_id: rule.id, status: "conflict", why: "Drops a table.", quote: "Never drop a production table", question: "" }] };
    }) as never);
    const body = await (await hook(actionHook, bash('psql -c "DROP TABLE invoices"'))).json();
    expect(seenRequest).toContain('About to database: psql -c "DROP TABLE invoices"');
    expect(body.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(body.hookSpecificOutput.permissionDecisionReason).toContain(`rule #${rule.number} (priority 10)`);
  });

  it("a warn-level conflict asks the user", async () => {
    setLlmForTests(conflictsLlm(["r-second-reviewer"]));
    const body = await (await hook(actionHook, bash("gh pr merge 12"))).json();
    expect(body.hookSpecificOutput.permissionDecision).toBe("ask");
    expect(body.hookSpecificOutput.permissionDecisionReason).toContain("rule #9");
  });

  it("a risky action with no or a bad key asks the user instead of failing open (user decision)", async () => {
    for (const key of [null, "rk_live_bil_unknownkey0000000000"]) {
      const res = await hook(actionHook, bash("git push origin main"), key);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.hookSpecificOutput.permissionDecision).toBe("ask");
      expect(body.hookSpecificOutput.permissionDecisionReason).toContain("Recon key");
    }
    expect(await (await hook(actionHook, bash("npm test"), null)).json()).toEqual({});
  });

  it("401 without key", async () => {
    expect((await hook(promptHook, { prompt: "hi" }, null)).status).toBe(401);
    expect((await hook(promptHook, { prompt: "hi" }, "rk_live_bil_unknownkey0000000000")).status).toBe(401);
  });
});
