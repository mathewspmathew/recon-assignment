import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCheck } from "@/lib/server/checks/run";
import type { Db } from "@/lib/server/db/client";
import { LlmError, type Llm } from "@/lib/server/llm";
import { listChecks, recordOutcome } from "@/lib/server/repo/checks";
import { updateRule } from "@/lib/server/repo/rules";
import { checks } from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";
import { createTestDb } from "../helpers/db";

const maya = { userId: "u-maya", projectId: "p-billing", prompt: "Ship my billing fix. Just merge it to main.", tool: "Playground" as const, weekday: 5 };

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});
afterEach(() => vi.unstubAllGlobals());

async function engineOf(id: string) {
  const [row] = await db.select({ engine: checks.engine, latencyMs: checks.latencyMs }).from(checks).where(eq(checks.id, id));
  return row;
}

describe("runCheck", () => {
  it("Maya's Friday billing request → stop with r-friday, r-rollback, r-second-reviewer", async () => {
    let seen = "";
    const llm = (async (req: { name: string; system: string; user: string }) => {
      seen = req.system + req.user;
      expect(req.name).toBe("recon_judgement");
      return {
        matches: [
          { rule_id: "r-friday", status: "conflict", why: "It's Friday and nobody on call signed off.", quote: "get explicit sign-off from whoever is on call", question: "Has Priya signed off?" },
          { rule_id: "r-rollback", status: "conflict", why: "No rollback plan.", quote: "write down how you would undo it", question: "" },
          { rule_id: "r-second-reviewer", status: "conflict", why: "No second reviewer.", quote: "made up words", question: "" },
          { rule_id: "r-not-a-rule", status: "conflict", why: "Invented.", quote: "", question: "" },
        ],
      };
    }) as Llm;
    const check = await runCheck(maya, { llm, db });
    expect(seen).toContain("Today is Friday");
    expect(seen).toContain("Priya Nair");
    expect(check.matches.map((m) => m.ruleId)).toEqual(["r-friday", "r-rollback", "r-second-reviewer"]);
    expect(check.verdict).toBe("stop");
    expect(check.outcome).toBe("pending");
    expect(check.questions[0]).toBe("Has Priya signed off?");
    expect(check.matches[0].why).toBe("It's Friday and nobody on call signed off.");
    expect(check.matches[2].quote).toBe("Any change to the payments or invoicing code needs approval from a second engineer on the billing team before merge.");
    expect((await engineOf(check.id)).engine).toBe("llm");
    expect((await listChecks(db, { userId: "u-maya" }))[0].id).toBe(check.id);
  });

  it("a clear check is saved as complied", async () => {
    const llm = (async () => ({ matches: [] })) as Llm;
    const check = await runCheck({ ...maya, prompt: "Summarise yesterday's error logs" }, { llm, db });
    expect(check.verdict).toBe("clear");
    expect(check.outcome).toBe("complied");
  });

  it("falls back to keywords when llm throws LlmError", async () => {
    const llm = (async () => {
      throw new LlmError("OpenRouter timed out after 20s.");
    }) as Llm;
    const check = await runCheck(maya, { llm, db });
    expect(check.verdict).toBe("stop");
    expect(check.matches.map((m) => m.ruleId)).toContain("r-friday");
    expect((await engineOf(check.id)).engine).toBe("keywords");
  });

  it("falls back when OPENROUTER_API_KEY is unset", async () => {
    expect(process.env.OPENROUTER_API_KEY).toBeFalsy();
    // The Neon driver uses fetch too, so pass everything through and only watch OpenRouter.
    const realFetch = globalThis.fetch;
    const openRouterCalls: string[] = [];
    vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("openrouter.ai")) openRouterCalls.push(String(url));
      return realFetch(url, init);
    });
    const check = await runCheck({ ...maya, weekday: 2 }, { db });
    expect(openRouterCalls).toEqual([]);
    expect(check.matches.map((m) => m.ruleId)).not.toContain("r-friday");
    expect((await engineOf(check.id)).engine).toBe("keywords");
  });

  it("never sends or stores secrets from the request", async () => {
    let seen = "";
    const llm = (async (req: { user: string }) => {
      seen = req.user;
      return { matches: [] };
    }) as Llm;
    const check = await runCheck({ ...maya, prompt: "Debug with postgresql://admin:hunter2pass@db.example.com/app" }, { llm, db });
    expect(seen).not.toContain("hunter2pass");
    expect(check.prompt).not.toContain("hunter2pass");
    expect((await listChecks(db, { userId: "u-maya" }))[0].prompt).toBe("Debug with postgresql://[redacted]@db.example.com/app");
  });

  it("decides the weekday in RECON_TIMEZONE, not the server's UTC clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T02:00:00Z")); // Saturday in UTC, Friday 18:00 in Los Angeles
    process.env.RECON_TIMEZONE = "America/Los_Angeles";
    try {
      let system = "";
      const llm = (async (req: { system: string }) => {
        system = req.system;
        return { matches: [] };
      }) as Llm;
      await runCheck({ userId: "u-maya", projectId: "p-billing", prompt: "ship it", tool: "Claude Code" }, { llm, db });
      expect(system).toContain("Today is Friday");
    } finally {
      delete process.env.RECON_TIMEZONE;
      vi.useRealTimers();
    }
  });

  it("rejects an unknown user or project", async () => {
    await expect(runCheck({ ...maya, userId: "u-nobody" }, { llm: (async () => ({ matches: [] })) as Llm, db })).rejects.toThrow("Unknown user or project.");
  });
});

describe("runCheck reuses a recent identical check", () => {
  const fromHook = { userId: "u-maya", projectId: "p-billing", prompt: "ship my billing fix", tool: "Claude Code" as const };
  const counting = () => {
    const calls = { n: 0 };
    const llm = (async () => {
      calls.n++;
      return { matches: [{ rule_id: "r-friday", status: "conflict", why: "Friday.", quote: "", question: "" }] };
    }) as Llm;
    return { calls, llm };
  };

  it("returns the same check, without a model call or a new row, for the same request within 10 minutes", async () => {
    const { calls, llm } = counting();
    const first = await runCheck(fromHook, { llm, db });
    const before = await db.$count(checks);
    const again = await runCheck({ ...fromHook, prompt: "  ship my billing fix " }, { llm, db });
    expect(again.id).toBe(first.id);
    expect(again.reused).toBe(true);
    expect(calls.n).toBe(1);
    expect(await db.$count(checks)).toBe(before);
  });

  it("checks again in the Playground, or when the weekday is given", async () => {
    const { calls, llm } = counting();
    await runCheck(fromHook, { llm, db });
    await runCheck({ ...fromHook, tool: "Playground" }, { llm, db });
    await runCheck({ ...fromHook, weekday: 5 }, { llm, db });
    expect(calls.n).toBe(3);
  });

  it("checks again when a rule changed since", async () => {
    const { calls, llm } = counting();
    await runCheck(fromHook, { llm, db });
    await updateRule(db, "r-changelog", { active: false });
    await runCheck(fromHook, { llm, db });
    expect(calls.n).toBe(2);
  });

  it("checks again after 10 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { calls, llm } = counting();
      await runCheck(fromHook, { llm, db });
      vi.setSystemTime(Date.now() + 11 * 60_000);
      await runCheck(fromHook, { llm, db });
      expect(calls.n).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("checks again when the earlier check already has a recorded decision", async () => {
    const { calls, llm } = counting();
    const first = await runCheck(fromHook, { llm, db });
    await recordOutcome(db, first.id, "overridden", "Priya approved in #oncall.");
    const again = await runCheck(fromHook, { llm, db });
    expect(again.id).not.toBe(first.id);
    expect(calls.n).toBe(2);
  });

  it("never reuses an answer from the keyword fallback", async () => {
    const down = (async () => {
      throw new LlmError("down");
    }) as Llm;
    const first = await runCheck(fromHook, { llm: down, db });
    const { calls, llm } = counting();
    const again = await runCheck(fromHook, { llm, db });
    expect(again.id).not.toBe(first.id);
    expect(calls.n).toBe(1);
  });
});
