import { cases, type EvalCase } from "../evals/cases";
import { createTestDb } from "../tests/helpers/db";
import { checks } from "@/lib/server/db/schema";
import { runCheck } from "@/lib/server/checks/run";
import { llmConfigured, llmModel, llmUsage, openRouterLlm } from "@/lib/server/llm";
import { inArray } from "drizzle-orm";
import type { Check } from "@/lib/types";

/**
 * Runs every case against the real model on the seeded recon-test database
 * (never the dev database: createTestDb refuses anything else).
 * Exit code 1 when fewer than 10 of 12 pass.
 */
const PASS_MARK = 10;
const CONCURRENCY = 4;

type Result = { c: EvalCase; check: Check; engine: string; latencyMs: number; pass: boolean; why: string };

function score(c: EvalCase, check: Check, engine: string): { pass: boolean; why: string } {
  if (engine !== "llm") return { pass: false, why: "the model failed and the keyword fallback answered" };
  const got = check.matches.filter((m) => m.status === "conflict").map((m) => m.ruleId);
  const missing = c.conflicts.filter((id) => !got.includes(id));
  const extra = got.filter((id) => !c.conflicts.includes(id) && !(c.optional ?? []).includes(id));
  const problems = [
    check.verdict !== c.verdict && `verdict ${check.verdict}, expected ${c.verdict}`,
    missing.length && `missing ${missing.join(", ")}`,
    extra.length && `unexpected ${extra.join(", ")}`,
  ].filter(Boolean);
  return { pass: problems.length === 0, why: problems.join("; ") };
}

async function main() {
  if (!llmConfigured()) throw new Error("OPENROUTER_API_KEY is not set (expected in .env.local).");
  const db = await createTestDb();
  console.log(`Model: ${llmModel()}  ·  ${cases.length} cases\n`);

  const results: Result[] = [];
  for (let i = 0; i < cases.length; i += CONCURRENCY) {
    const batch = await Promise.all(
      cases.slice(i, i + CONCURRENCY).map(async (c) => {
        const check = await runCheck({ userId: c.userId, projectId: c.projectId, prompt: c.prompt, tool: "Playground", weekday: c.weekday }, { db, llm: openRouterLlm });
        return { c, check };
      }),
    );
    const rows = await db.select({ id: checks.id, engine: checks.engine, latencyMs: checks.latencyMs }).from(checks).where(inArray(checks.id, batch.map((b) => b.check.id)));
    for (const { c, check } of batch) {
      const row = rows.find((r) => r.id === check.id)!;
      results.push({ c, check, engine: row.engine, latencyMs: row.latencyMs, ...score(c, check, row.engine) });
    }
  }

  for (const r of results) {
    const got = r.check.matches.map((m) => `${m.ruleId}:${m.status}`).join(", ") || "none";
    console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.c.name}`);
    console.log(`      expected ${r.c.verdict} [${r.c.conflicts.join(", ") || "none"}]  got ${r.check.verdict} [${got}]  ${r.latencyMs} ms`);
    if (!r.pass) console.log(`      → ${r.why}`);
  }
  const passed = results.filter((r) => r.pass).length;
  const u = llmUsage();
  const avg = Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / results.length);
  console.log(`\n${passed}/${results.length} passed  ·  average latency ${avg} ms  ·  ${u.calls} model calls, ${u.promptTokens + u.completionTokens} tokens (${u.promptTokens} in, ${u.completionTokens} out)`);
  process.exit(passed >= PASS_MARK ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
