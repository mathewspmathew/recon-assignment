import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { setDbForTests, type Db } from "@/lib/server/db/client";
import { connections } from "@/lib/server/db/schema";
import { desc } from "drizzle-orm";
import { DEMO_KEYS } from "@/lib/server/db/seed-data";
import { createTestDb } from "../helpers/db";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  setDbForTests(db);
});
afterAll(() => setDbForTests(null));

function rpc(method: string, params: Record<string, unknown>, id: number, auth?: string) {
  return new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      "user-agent": "claude-code/2.1.0",
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
}

async function readRpc(res: Response) {
  const text = await res.text();
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const data = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
    return JSON.parse(data.at(-1)!);
  }
  return JSON.parse(text);
}

const init = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } };

describe("MCP route", () => {
  it("POST tools/list without Authorization → 401", async () => {
    const res = await POST(rpc("tools/list", {}, 1));
    expect(res.status).toBe(401);
  });

  it("with an unknown key → 401 and no connection logged", async () => {
    const before = await db.$count(connections);
    const res = await POST(rpc("tools/list", {}, 1, "rk_live_bil_notarealkey000000000000"));
    expect(res.status).toBe(401);
    expect(await db.$count(connections)).toBe(before);
  });

  it("with a seeded demo key → 200 and lists recon_check, recon_record_outcome, recon_list_rules", async () => {
    const key = DEMO_KEYS[0].secret;
    const initRes = await POST(rpc("initialize", init, 1, key));
    expect(initRes.status).toBe(200);
    const initBody = await readRpc(initRes);
    expect(initBody.result.serverInfo.name).toBe("recon");
    expect(initBody.result.instructions).toContain("call recon_check");

    const res = await POST(rpc("tools/list", {}, 2, key));
    expect(res.status).toBe(200);
    const names = (await readRpc(res)).result.tools.map((t: { name: string }) => t.name).sort();
    expect(names).toEqual(["recon_check", "recon_list_rules", "recon_record_outcome"]);
  });

  it("a tools/call runs the tool as the key's user and logs a connection", async () => {
    const key = DEMO_KEYS[0].secret;
    const res = await POST(rpc("tools/call", { name: "recon_list_rules", arguments: { topic: "Money" } }, 3, key));
    expect(res.status).toBe(200);
    const body = await readRpc(res);
    expect(body.result.isError).toBeFalsy();
    expect(body.result.content[0].text).toContain("Payment changes need a second reviewer");
    const [latest] = await db.select().from(connections).orderBy(desc(connections.at)).limit(1);
    expect(latest).toMatchObject({ keyId: DEMO_KEYS[0].id, tool: "Claude Code", method: "recon_list_rules" });
  });
});
