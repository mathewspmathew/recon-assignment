import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { detectTool, type Caller } from "@/lib/server/auth";
import { setDbForTests, type Db } from "@/lib/server/db/client";
import { setLlmForTests } from "@/lib/server/llm";
import { reconCheck, reconListRules, reconRecordOutcome } from "@/lib/server/mcp/tools";
import { getCheck } from "@/lib/server/repo/checks";
import { runCheck } from "@/lib/server/checks/run";
import { createTestDb } from "../helpers/db";
import { conflictsLlm } from "../helpers/llm";

const maya: Caller = { keyId: "k-1", userId: "u-maya", projectId: "p-billing", tool: "Claude Code" };
const priya: Caller = { keyId: "k-2", userId: "u-priya", projectId: "p-web", tool: "Cursor" };

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  setDbForTests(db);
  setLlmForTests(conflictsLlm(["r-friday", "r-second-reviewer"]));
});
afterAll(() => {
  setDbForTests(null);
  setLlmForTests(null);
});

const checkIdOf = (text: string) => text.match(/check_id: (\S+)/)![1];

describe("MCP tools", () => {
  it("reconCheck returns check_id and the conflicting rules", async () => {
    const res = await reconCheck(maya, { task: "Ship my billing fix", plan: "Merge to main" });
    expect(res.isError).toBeFalsy();
    const text = res.content[0].text;
    expect(text).toMatch(/^Stop/);
    expect(text).toContain("#1 Friday releases need on-call sign-off (org), priority 9:");
    expect(text).toContain("#9 Payment changes need a second reviewer (project), priority 6:");
    const id = checkIdOf(text);
    expect(res.structuredContent).toMatchObject({ check_id: id, verdict: "stop" });
    const stored = (await getCheck(db, id))!;
    expect(stored.tool).toBe("Claude Code");
    expect(stored.prompt).toContain("Ship my billing fix");
    expect(stored.prompt).toContain("Merge to main");
  });

  it("reconRecordOutcome overridden without reason on priority 9 returns isError and leaves the check pending", async () => {
    const id = checkIdOf((await reconCheck(maya, { task: "Ship my billing fix" })).content[0].text);
    const res = await reconRecordOutcome(maya, { check_id: id, outcome: "overridden" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("needs a reason");
    expect((await getCheck(db, id))!.outcome).toBe("pending");

    const ok = await reconRecordOutcome(maya, { check_id: id, outcome: "overridden", reason: "Priya approved in #oncall." });
    expect(ok.isError).toBeFalsy();
    expect((await getCheck(db, id))!.reason).toBe("Priya approved in #oncall.");
  });

  it("reconRecordOutcome rejects a check_id from another user", async () => {
    const id = checkIdOf((await reconCheck(maya, { task: "Ship my billing fix" })).content[0].text);
    const res = await reconRecordOutcome(priya, { check_id: id, outcome: "complied" });
    expect(res.isError).toBe(true);
    expect((await getCheck(db, id))!.outcome).toBe("pending");
  });

  it("reconRecordOutcome overridden on a priority-10 conflict returns isError even with a reason", async () => {
    setLlmForTests(conflictsLlm(["r-prod-data"]));
    const id = checkIdOf((await reconCheck(maya, { task: "Debug renewals with a dump of the production customers table" })).content[0].text);
    const res = await reconRecordOutcome(maya, { check_id: id, outcome: "overridden", reason: "Incident, I promise." });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("Priority 10 rules can't be overridden.");
    expect((await getCheck(db, id))!.outcome).toBe("pending");
  });

  it("reconListRules returns org + project rules for the caller's project only", async () => {
    const all = (await reconListRules(maya, {})).content[0].text;
    expect(all).toContain("Payment changes need a second reviewer");
    expect(all).toContain("Friday releases need on-call sign-off");
    expect(all).not.toContain("User-facing features ship behind a flag");
    const money = (await reconListRules(maya, { topic: "money" })).content[0].text;
    expect(money).toContain("Invoices are immutable once sent");
    expect(money).not.toContain("Friday releases");
  });

  describe("check_id reuse", () => {
    const hookCheck = () => runCheck({ userId: "u-maya", projectId: "p-billing", prompt: "ship my billing fix", tool: "Claude Code" });

    it("returns the prompt hook's check for the same request, without a model call", async () => {
      const earlier = await hookCheck();
      let calls = 0;
      setLlmForTests((async () => {
        calls++;
        return { matches: [] };
      }) as never);
      const res = await reconCheck(maya, { task: "Ship Maya's billing fix", check_id: earlier.id });
      expect(calls).toBe(0);
      expect(checkIdOf(res.content[0].text)).toBe(earlier.id);
      expect(res.content[0].text).toContain('Reused Recon\'s answer from 0 min ago for "ship my billing fix"');
      expect(res.structuredContent).toMatchObject({ check_id: earlier.id, verdict: "stop", reused: true });
    });

    it("checks again when a plan is given: the plan is new information", async () => {
      const earlier = await hookCheck();
      const res = await reconCheck(maya, { task: "Ship my billing fix", plan: "git push origin main", check_id: earlier.id });
      expect(checkIdOf(res.content[0].text)).not.toBe(earlier.id);
    });

    it("checks again for another user's check_id, without revealing it", async () => {
      const earlier = await hookCheck();
      const res = await reconCheck(priya, { task: "Ship my billing fix", check_id: earlier.id });
      expect(checkIdOf(res.content[0].text)).not.toBe(earlier.id);
      expect(res.content[0].text).not.toContain("Reused");
    });

    it("checks again when a newer check exists, so an old clear answer can't be picked", async () => {
      const earlier = await hookCheck();
      await runCheck({ userId: "u-maya", projectId: "p-billing", prompt: "deploy the billing service", tool: "Claude Code" });
      const res = await reconCheck(maya, { task: "Ship my billing fix", check_id: earlier.id });
      expect(checkIdOf(res.content[0].text)).not.toBe(earlier.id);
    });
  });

  it("detectTool maps user agents", () => {
    expect(detectTool("claude-code/2.1.0 (cli)")).toBe("Claude Code");
    expect(detectTool("claude-cli/1.0")).toBe("Claude Code");
    expect(detectTool("Cursor/1.2 (darwin)")).toBe("Cursor");
    expect(detectTool("codex_cli_rs/0.9")).toBe("Codex");
    expect(detectTool(null)).toBe("Claude Code");
  });
});
