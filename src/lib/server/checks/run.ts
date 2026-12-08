import { and, desc, eq, gte, max, or } from "drizzle-orm";
import type { Check, RunCheckInput } from "@/lib/types";
import { getDb, type Db } from "../db/client";
import { newId } from "../db/ids";
import { checks, rules as rulesTable, type Engine } from "../db/schema";
import { getLlm, llmConfigured, openRouterLlm, type Llm } from "../llm";
import { getCheck, insertCheck } from "../repo/checks";
import { getProject, listMembers, onCallMember } from "../repo/org";
import { activeRulesFor } from "../repo/rules";
import { keywordJudgements } from "./keyword";
import { buildJudgePrompt, JudgementSchema, type RawJudgement } from "./prompt";
import { redactSecrets } from "./redact";
import { composeReply, pickQuestions } from "./reply";
import { decideVerdict, verifyMatches } from "./verify";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Today's weekday in the team's timezone (RECON_TIMEZONE, e.g. "America/Los_Angeles"),
 * not the server's clock, which is UTC on Vercel. Falls back to the server's day.
 */
export function currentWeekday(now = new Date()): number {
  const tz = process.env.RECON_TIMEZONE;
  if (tz) {
    try {
      const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(now);
      const day = WEEKDAYS.indexOf(name);
      if (day >= 0) return day;
    } catch {
      // Unknown timezone: use the server's day.
    }
  }
  return now.getDay();
}

/** How long a check's answer can be reused for the same request. */
export const REUSE_WINDOW_MS = 10 * 60_000;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * A recent check whose answer still holds, so Recon can return it instead of
 * asking the model again. It must be by the same person in the same project,
 * at most 10 minutes old, answered by the model (not the keyword fallback),
 * made on the same weekday, with no rule edited, added or switched on or off
 * since, and still open: no decision recorded on a conflict, and not settled
 * by a hook. Then either:
 * - `prompt`: the same request, word for word (after redaction), or
 * - `checkId`: that check, if it is this person's newest one, so an agent
 *   can't pick an older, friendlier answer.
 */
export async function findReusableCheck(
  db: Db,
  q: { userId: string; projectId: string; weekday: number; prompt?: string; checkId?: string },
): Promise<Check | null> {
  const recent = await db
    .select({ id: checks.id, createdAt: checks.createdAt, prompt: checks.prompt, engine: checks.engine, verdict: checks.verdict, outcome: checks.outcome, coveredBy: checks.coveredBy })
    .from(checks)
    .where(and(eq(checks.userId, q.userId), eq(checks.projectId, q.projectId), gte(checks.createdAt, new Date(Date.now() - REUSE_WINDOW_MS))))
    .orderBy(desc(checks.createdAt))
    .limit(q.checkId ? 1 : 20);
  const want = q.prompt !== undefined ? squash(q.prompt) : null;
  const row = q.checkId ? recent.find((r) => r.id === q.checkId) : recent.find((r) => want !== null && squash(r.prompt) === want);
  if (!row) return null;
  const open = row.verdict === "clear" || row.outcome === "pending";
  if (row.engine !== "llm" || !open || row.coveredBy || currentWeekday(row.createdAt) !== q.weekday) return null;

  const [{ changed }] = await db
    .select({ changed: max(rulesTable.updatedAt) })
    .from(rulesTable)
    .where(or(eq(rulesTable.scope, "org"), eq(rulesTable.projectId, q.projectId)));
  // Same millisecond counts as changed: never reuse across an edit.
  if (changed && changed.getTime() >= row.createdAt.getTime()) return null;

  const check = await getCheck(db, row.id);
  return check ? { ...check, reused: true } : null;
}

/**
 * One check, shared by the Playground, the MCP server and the hooks.
 * The model proposes which rules apply and whether the request conflicts;
 * code verifies every claim, takes priority from the database and decides
 * the verdict. If the model is unavailable, the keyword fallback answers.
 */
export async function runCheck(input: RunCheckInput, deps: { llm?: Llm; db?: Db } = {}): Promise<Check> {
  const db = deps.db ?? getDb();
  const llm = deps.llm ?? getLlm();
  const started = Date.now();

  const [members, project, onCall, rules] = await Promise.all([
    listMembers(db),
    getProject(db, input.projectId),
    onCallMember(db),
    activeRulesFor(db, input.projectId),
  ]);
  const user = members.find((m) => m.id === input.userId);
  if (!user || !project) throw new Error("Unknown user or project.");

  const weekday = input.weekday ?? currentWeekday();
  // Secrets never reach the model or the log.
  const request = redactSecrets(input.prompt);
  // The same request again (a retried prompt, a repeated push): return the answer
  // already given. The Playground and a forced weekday always check afresh.
  if (input.reuse !== false && input.weekday === undefined && input.tool !== "Playground") {
    const earlier = await findReusableCheck(db, { userId: user.id, projectId: project.id, weekday, prompt: request });
    if (earlier) return earlier;
  }
  let raw: RawJudgement[];
  let engine: Engine = "llm";
  try {
    if (llm === openRouterLlm && !llmConfigured()) throw new Error("OPENROUTER_API_KEY is not set.");
    const { system, user: userMsg } = buildJudgePrompt(
      { userName: user.name, projectName: project.name, projectDescription: project.description, weekdayName: WEEKDAYS[weekday] ?? "Friday", onCallName: onCall?.name ?? null, rules },
      request,
    );
    raw = (await llm({ name: "recon_judgement", system, user: userMsg, schema: JudgementSchema })).matches;
  } catch (e) {
    // Never log the request itself: it may contain secrets.
    console.warn(`[recon] model unavailable, using keyword fallback: ${e instanceof Error ? e.message : "unknown error"}`);
    raw = keywordJudgements(rules, request, weekday);
    engine = "keywords";
  }

  const matches = verifyMatches(raw, rules, new Map([[project.id, project.name]]));
  const verdict = decideVerdict(matches);
  const check: Check = {
    id: newId("c"),
    createdAt: new Date().toISOString(),
    userId: user.id,
    userName: user.name,
    projectId: project.id,
    projectName: project.name,
    tool: input.tool,
    prompt: request,
    matches: matches.map(({ quoteVerified: _q, ...m }) => (void _q, m)),
    verdict,
    reply: composeReply(matches, verdict),
    questions: pickQuestions(raw, matches, onCall?.name ?? null),
    outcome: matches.some((m) => m.status === "conflict") ? "pending" : "complied",
    reason: null,
  };
  await insertCheck(db, { ...check, matches, engine, latencyMs: Date.now() - started });
  return check;
}
