import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getLlm, llmConfigured, LlmError, llmUsage, openRouterLlm, resetLlmUsage, setLlmForTests, type Llm } from "@/lib/server/llm";

const schema = z.object({ ok: z.boolean() });
const req = { name: "probe", system: "sys", user: "hello", schema };

function reply(content: string, status = 200) {
  return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content } }], usage: { prompt_tokens: 100, completion_tokens: 7, total_tokens: 107 } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  process.env.OPENROUTER_API_KEY = "test-key";
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  process.env.OPENROUTER_API_KEY = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const sentBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

describe("OpenRouter client", () => {
  it("sends model, json_schema response_format and no temperature", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"ok":true}'));
    await openRouterLlm(req);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer test-key");
    const body = sentBody();
    expect(body.model).toBe(process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-5.5");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema).toMatchObject({ name: "probe", strict: true });
    expect(body.response_format.json_schema.schema.properties.ok.type).toBe("boolean");
    expect(body.max_tokens).toBe(1200);
    expect("temperature" in body).toBe(false);
    expect("top_p" in body).toBe(false);
    expect(body.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hello" },
    ]);
  });

  it("returns parsed data when the reply matches the schema", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"ok":true}'));
    await expect(openRouterLlm(req)).resolves.toEqual({ ok: true });
  });

  it("re-asks once with the validation error when JSON is invalid, then succeeds", async () => {
    fetchMock.mockResolvedValueOnce(reply('{"ok":"yes"}')).mockResolvedValueOnce(reply('{"ok":false}'));
    await expect(openRouterLlm(req)).resolves.toEqual({ ok: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const messages = sentBody(1).messages;
    expect(messages.at(-2)).toEqual({ role: "assistant", content: '{"ok":"yes"}' });
    expect(messages.at(-1).role).toBe("user");
    expect(messages.at(-1).content).toContain("did not match the schema");
  });

  it("throws LlmError after a second invalid reply", async () => {
    fetchMock.mockResolvedValueOnce(reply("not json")).mockResolvedValueOnce(reply("still not json"));
    await expect(openRouterLlm(req)).rejects.toBeInstanceOf(LlmError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws LlmError on HTTP 5xx and on a 20s timeout", async () => {
    fetchMock.mockResolvedValueOnce(new Response("upstream down", { status: 502 }));
    await expect(openRouterLlm(req)).rejects.toBeInstanceOf(LlmError);

    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))),
    );
    const pending = openRouterLlm(req);
    const assertion = expect(pending).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;
  });

  it("throws LlmError without calling fetch when the key is missing", async () => {
    process.env.OPENROUTER_API_KEY = "";
    expect(llmConfigured()).toBe(false);
    await expect(openRouterLlm(req)).rejects.toBeInstanceOf(LlmError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("adds up token usage across calls, re-asks included", async () => {
    resetLlmUsage();
    fetchMock.mockResolvedValueOnce(reply('{"ok":"yes"}')).mockResolvedValueOnce(reply('{"ok":true}'));
    await openRouterLlm(req);
    expect(llmUsage()).toEqual({ calls: 2, promptTokens: 200, completionTokens: 14 });
  });

  it("getLlm returns the test override when set", async () => {
    const fake: Llm = async () => ({ ok: true }) as never;
    setLlmForTests(fake);
    expect(getLlm()).toBe(fake);
    setLlmForTests(null);
    expect(getLlm()).toBe(openRouterLlm);
  });
});
