import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/server/db/client";
import { getCheck, getStats, insertCheck, listViolations, OutcomeError, recordOutcome } from "@/lib/server/repo/checks";
import { createTestDb } from "../helpers/db";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe("checks repo", () => {
  it("seed produces 11 violation rows", async () => {
    const rows = await listViolations(db, {});
    expect(rows).toHaveLength(11);
    expect(rows.map((r) => r.createdAt)).toEqual([...rows.map((r) => r.createdAt)].sort().reverse());
  });

  it("recordOutcome overridden on a priority-8 conflict without reason throws", async () => {
    await expect(recordOutcome(db, "c-seed-5", "overridden")).rejects.toThrow(
      new OutcomeError("This rule is priority 8 or higher, so overriding it needs a reason."),
    );
  });

  it("recordOutcome overridden on a priority-10 conflict throws even with a reason", async () => {
    await expect(recordOutcome(db, "c-seed-4", "overridden", "Incident, approved.")).rejects.toThrow("Priority 10 rules can't be overridden.");
    expect((await getCheck(db, "c-seed-4"))!.outcome).toBe("complied");
  });

  it("recordOutcome stores an override with its reason", async () => {
    const c = await recordOutcome(db, "c-seed-11", "overridden", "  Hotfix for INC-300.  ");
    expect(c.outcome).toBe("overridden");
    expect(c.reason).toBe("Hotfix for INC-300.");
  });

  it("a recorded outcome can't be changed afterwards", async () => {
    await recordOutcome(db, "c-seed-11", "complied");
    await expect(recordOutcome(db, "c-seed-11", "overridden", "Changed my mind.")).rejects.toThrow(
      new OutcomeError("This check already has a recorded outcome.", 409),
    );
    const c = (await getCheck(db, "c-seed-11"))!;
    expect(c.outcome).toBe("complied");
    expect(c.reason).toBeNull();
  });

  it("recording an outcome settles the same person's other pending checks for the same rules", async () => {
    const base = { createdAt: new Date().toISOString(), userId: "u-maya", userName: "Maya Chen", projectId: "p-billing", projectName: "Billing service", tool: "Claude Code" as const, verdict: "stop" as const, reply: "r", questions: [], outcome: "pending" as const, reason: null, engine: "llm" as const, latencyMs: 1 };
    const friday = { ruleId: "r-friday", ruleNumber: 1, ruleTitle: "x", ruleVersion: 2, scope: "org" as const, projectName: null, priority: 9, status: "conflict" as const, why: "w", quote: "q" };
    const rollback = { ...friday, ruleId: "r-rollback", ruleNumber: 2, ruleVersion: 1, priority: 6 };
    await insertCheck(db, { ...base, id: "c-prompt-hook", prompt: "ship it", matches: [friday] });
    await insertCheck(db, { ...base, id: "c-other-rule", prompt: "dump prod", matches: [{ ...friday, ruleId: "r-prod-data", ruleNumber: 5, ruleVersion: 1, priority: 10 }] });
    await insertCheck(db, { ...base, id: "c-mcp", prompt: "ship it", matches: [friday, rollback] });
    await recordOutcome(db, "c-mcp", "overridden", "Priya approved.");
    expect((await getCheck(db, "c-prompt-hook"))!).toMatchObject({ outcome: "overridden", reason: "Priya approved." });
    expect((await getCheck(db, "c-other-rule"))!.outcome).toBe("pending");
    expect((await getCheck(db, "c-seed-11"))!.outcome).toBe("pending");
  });

  it("getStats counts overrides this week", async () => {
    const s = await getStats(db);
    expect(s.overridesThisWeek).toBe(2);
    expect(s.activeRules).toBe(11);
    expect(s.dayLabels).toHaveLength(7);
  });

  it("insertCheck then getCheck round-trips the matches", async () => {
    await insertCheck(db, {
      id: "c-new",
      createdAt: new Date().toISOString(),
      userId: "u-maya",
      userName: "Maya Chen",
      projectId: "p-billing",
      projectName: "Billing service",
      tool: "Playground",
      prompt: "ship it",
      matches: [
        { ruleId: "r-rollback", ruleNumber: 2, ruleTitle: "x", ruleVersion: 1, scope: "org", projectName: null, priority: 6, status: "conflict", why: "w", quote: "q" },
        { ruleId: "r-friday", ruleNumber: 1, ruleTitle: "x", ruleVersion: 2, scope: "org", projectName: null, priority: 9, status: "conflict", why: "w", quote: "q" },
      ],
      verdict: "stop",
      reply: "r",
      questions: ["a?"],
      outcome: "pending",
      reason: null,
      engine: "llm",
      latencyMs: 12,
    });
    const c = (await getCheck(db, "c-new"))!;
    expect(c.userName).toBe("Maya Chen");
    expect(c.matches.map((m) => m.ruleId)).toEqual(["r-friday", "r-rollback"]);
    expect(c.matches[0].ruleTitle).toBe("Friday releases need on-call sign-off");
    expect(c.questions).toEqual(["a?"]);
  });
});
