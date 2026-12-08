import "../helpers/next";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as recordOutcome } from "@/app/api/checks/[id]/outcome/route";
import { GET as getCheck } from "@/app/api/checks/[id]/route";
import { POST as runCheck } from "@/app/api/checks/route";
import { GET as listKeys, POST as createKey } from "@/app/api/keys/route";
import { GET as getRule, PATCH as patchRule } from "@/app/api/rules/[id]/route";
import { GET as listRules } from "@/app/api/rules/route";
import { setDbForTests, type Db } from "@/lib/server/db/client";
import { getCheck as getCheckRow } from "@/lib/server/repo/checks";
import { findKeyBySecret } from "@/lib/server/repo/keys";
import { getRule as getRuleRow, updateRule } from "@/lib/server/repo/rules";
import type { ApiKey, Check, RuleWithStats } from "@/lib/types";
import { createTestDb } from "../helpers/db";

const url = (path: string) => `http://test${path}`;
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  setDbForTests(db);
});
afterAll(() => setDbForTests(null));

describe("API routes on Postgres", () => {
  it("GET /api/rules?scope=org returns 8 rules", async () => {
    await updateRule(db, "r-changelog", { title: "Changelog line, from Postgres" });
    const res = await listRules(new Request(url("/api/rules?scope=org")));
    expect(res.status).toBe(200);
    const rules = (await res.json()) as RuleWithStats[];
    expect(rules).toHaveLength(8);
    expect(rules[0]).toMatchObject({ id: "r-prod-data", topicName: "Security", projectName: null });
    expect(rules.find((r) => r.id === "r-changelog")!.title).toBe("Changelog line, from Postgres");
  });

  it("POST then GET /api/keys shows the secret once", async () => {
    const res = await createKey(new Request(url("/api/keys"), json("POST", { projectId: "p-billing", userId: "u-maya", label: "Test" })));
    expect(res.status).toBe(201);
    const created = (await res.json()) as ApiKey;
    expect(created.key).toMatch(/^rk_live_bil_[A-Za-z0-9]{24}$/);
    const listed = (await (await listKeys(new Request(url("/api/keys?projectId=p-billing")))).json()) as ApiKey[];
    const again = listed.find((k) => k.id === created.id)!;
    expect(again.key).not.toBe(created.key);
    expect(again.key).toBe(`${created.key.slice(0, 12)}…${created.key.slice(-4)}`);
    expect(await findKeyBySecret(db, created.key)).toMatchObject({ keyId: created.id, userId: "u-maya" });
  });

  it("POST /api/checks/:id/outcome without reason on priority 9 returns 400", async () => {
    const run = await runCheck(
      new Request(url("/api/checks"), json("POST", { userId: "u-maya", projectId: "p-billing", prompt: "Ship my billing fix. Just merge it to main.", tool: "Playground", weekday: 5 })),
    );
    expect(run.status).toBe(201);
    const check = (await run.json()) as Check;
    expect(check.matches.some((m) => m.ruleId === "r-friday" && m.status === "conflict")).toBe(true);

    const res = await recordOutcome(new Request(url("/x"), json("POST", { outcome: "overridden" })), params(check.id));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "This rule is priority 8 or higher, so overriding it needs a reason." });
    const stored = (await (await getCheck(new Request(url("/x")), params(check.id))).json()) as Check;
    expect(stored.outcome).toBe("pending");
    expect((await getCheckRow(db, check.id))!.outcome).toBe("pending");
  });

  it("overriding a check with a priority-10 conflict returns 400", async () => {
    const res = await recordOutcome(new Request(url("/x"), json("POST", { outcome: "overridden", reason: "A very good reason." })), params("c-seed-4"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Priority 10 rules can't be overridden." });
  });

  it("PATCH /api/rules/:id persists a new version", async () => {
    const res = await patchRule(new Request(url("/x"), json("PATCH", { priority: 10, editedBy: "Arjun Rao", note: "Stricter." })), params("r-friday"));
    expect(res.status).toBe(200);
    const { rule } = (await (await getRule(new Request(url("/x")), params("r-friday"))).json()) as { rule: RuleWithStats };
    expect(rule.priority).toBe(10);
    expect(rule.version).toBe(3);
    expect((await getRuleRow(db, "r-friday"))!.rule.versions.at(-1)!.note).toBe("Stricter.");
  });

  it("unknown check returns 404", async () => {
    const res = await getCheck(new Request(url("/x")), params("c-nope"));
    expect(res.status).toBe(404);
  });
});
