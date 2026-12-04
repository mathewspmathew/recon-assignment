import "../helpers/next";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as resetDemo } from "@/app/api/demo/reset/route";
import { POST as createKey } from "@/app/api/keys/route";
import { GET as passcodeInfo, POST as checkPasscode } from "@/app/api/passcode/route";
import { PATCH as patchRule } from "@/app/api/rules/[id]/route";
import { POST as createRule } from "@/app/api/rules/route";
import { setDbForTests } from "@/lib/server/db/client";
import { createTestDb } from "../helpers/db";

const req = (path: string, method: string, body: unknown, passcode?: string) =>
  new Request(`http://test${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(passcode ? { "x-recon-passcode": passcode } : {}) },
  });
const keyBody = { projectId: "p-billing", userId: "u-maya" };

beforeEach(async () => {
  setDbForTests(await createTestDb());
  process.env.RECON_ADMIN_PASSCODE = "open-sesame-42";
});
afterEach(() => {
  delete process.env.RECON_ADMIN_PASSCODE;
});
afterAll(() => setDbForTests(null));

describe("admin passcode", () => {
  it("POST /api/keys without passcode → 401 when RECON_ADMIN_PASSCODE is set", async () => {
    expect((await createKey(req("/api/keys", "POST", keyBody))).status).toBe(401);
    expect((await createKey(req("/api/keys", "POST", keyBody, "wrong"))).status).toBe(401);
    expect((await createKey(req("/api/keys", "POST", keyBody, "open-sesame-42"))).status).toBe(201);
  });

  it("guards creating and editing rules and resetting the demo", async () => {
    const rule = { scope: "org", topicId: "t-data", text: "Back up before you migrate.", priority: 5 };
    expect((await createRule(req("/api/rules", "POST", rule))).status).toBe(401);
    expect((await patchRule(req("/x", "PATCH", { active: false }), { params: Promise.resolve({ id: "r-friday" }) })).status).toBe(401);
    expect((await resetDemo(req("/api/demo/reset", "POST", {}))).status).toBe(401);
    expect((await createRule(req("/api/rules", "POST", rule, "open-sesame-42"))).status).toBe(201);
  });

  it("needs nothing when no passcode is configured", async () => {
    delete process.env.RECON_ADMIN_PASSCODE;
    expect((await createKey(req("/api/keys", "POST", keyBody))).status).toBe(201);
    expect(await (await passcodeInfo()).json()).toEqual({ required: false });
  });

  it("the login page can ask whether a passcode is needed and check one", async () => {
    expect(await (await passcodeInfo()).json()).toEqual({ required: true });
    expect((await checkPasscode(req("/api/passcode", "POST", { passcode: "nope" }))).status).toBe(401);
    expect((await checkPasscode(req("/api/passcode", "POST", { passcode: "open-sesame-42" }))).status).toBe(200);
  });
});
