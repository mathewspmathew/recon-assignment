import { z } from "zod";

/**
 * OpenRouter client for structured output. Every call asks for JSON matching a
 * zod schema, validates it, and re-asks once with the validation error. Any
 * failure (no key, HTTP error, timeout, bad JSON twice) is an LlmError, which
 * callers treat as "use the fallback".
 */
export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}

export type LlmRequest<T> = { name: string; system: string; user: string; schema: z.ZodType<T>; maxTokens?: number };
export type Llm = <T>(req: LlmRequest<T>) => Promise<T>;

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "anthropic/claude-haiku-5.5";
/** One deadline for the whole call, re-ask included. */
const TIMEOUT_MS = 20_000;

type Message = { role: "system" | "user" | "assistant"; content: string };

/** Running token totals for this process (the eval prints them). */
const usage = { calls: 0, promptTokens: 0, completionTokens: 0 };
export const llmUsage = () => ({ ...usage });
export function resetLlmUsage() {
  Object.assign(usage, { calls: 0, promptTokens: 0, completionTokens: 0 });
}

export function llmConfigured() {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export const llmModel = () => process.env.OPENROUTER_MODEL || DEFAULT_MODEL;

function parseJson(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}

async function complete(messages: Message[], req: LlmRequest<unknown>, signal: AbortSignal): Promise<string> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "X-Title": "Recon",
      },
      body: JSON.stringify({
        model: llmModel(),
        messages,
        max_tokens: req.maxTokens ?? 1200,
        response_format: {
          type: "json_schema",
          json_schema: { name: req.name, strict: true, schema: z.toJSONSchema(req.schema) },
        },
      }),
    });
  } catch (e) {
    if (signal.aborted) throw new LlmError(`OpenRouter timed out after ${TIMEOUT_MS / 1000}s.`);
    throw new LlmError(`OpenRouter request failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) throw new LlmError(`OpenRouter returned HTTP ${res.status}.`);
  const data = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: unknown } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  } | null;
  usage.calls++;
  usage.promptTokens += data?.usage?.prompt_tokens ?? 0;
  usage.completionTokens += data?.usage?.completion_tokens ?? 0;
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new LlmError("OpenRouter returned no message content.");
  return content;
}

export const openRouterLlm: Llm = async <T>(req: LlmRequest<T>): Promise<T> => {
  if (!llmConfigured()) throw new LlmError("OPENROUTER_API_KEY is not set.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new LlmError(`OpenRouter timed out after ${TIMEOUT_MS / 1000}s.`)), TIMEOUT_MS);
  try {
    const messages: Message[] = [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ];
    for (let attempt = 0; attempt < 2; attempt++) {
      const content = await complete(messages, req as LlmRequest<unknown>, controller.signal);
      let problem: string;
      try {
        const parsed = req.schema.safeParse(parseJson(content));
        if (parsed.success) return parsed.data;
        problem = z.prettifyError(parsed.error);
      } catch (e) {
        problem = `Not valid JSON (${e instanceof Error ? e.message : "parse error"}).`;
      }
      messages.push(
        { role: "assistant", content },
        { role: "user", content: `Your reply did not match the schema: ${problem}\nReply again with only JSON that matches the schema.` },
      );
    }
    throw new LlmError("The model's reply did not match the schema twice.");
  } finally {
    clearTimeout(timer);
  }
};

const g = globalThis as unknown as { __reconTestLlm?: Llm | null };

export function getLlm(): Llm {
  return g.__reconTestLlm ?? openRouterLlm;
}

export function setLlmForTests(llm: Llm | null) {
  g.__reconTestLlm = llm;
}
