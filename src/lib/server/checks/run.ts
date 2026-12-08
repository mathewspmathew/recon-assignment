import type { Check, RunCheckInput } from "@/lib/types";
import { getDb, type Db } from "../db/client";
import { newId } from "../db/ids";
import type { Engine } from "../db/schema";
import { getLlm, llmConfigured, openRouterLlm, type Llm } from "../llm";
import { insertCheck } from "../repo/checks";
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
