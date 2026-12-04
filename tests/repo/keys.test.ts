import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/server/db/client";
import { apiKeys } from "@/lib/server/db/schema";
import { DEMO_KEYS } from "@/lib/server/db/seed-data";
import { createApiKey, findKeyBySecret, listApiKeys, revokeApiKey } from "@/lib/server/repo/keys";
import { createTestDb } from "../helpers/db";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe("keys repo", () => {
  it("createApiKey returns the secret once and stores only a hash", async () => {
    const { key, secret } = await createApiKey(db, { projectId: "p-billing", userId: "u-maya" });
    expect(key.key).toBe(secret);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, key.id));
    expect(row.keyHash).not.toBe(secret);
    expect(Object.values(row)).not.toContain(secret);
    const listed = await listApiKeys(db, "p-billing");
    expect(listed[0].id).toBe(key.id);
    expect(listed[0].key).not.toBe(secret);
    expect(listed[0].key.endsWith(`…${secret.slice(-4)}`)).toBe(true);
  });

  it("findKeyBySecret finds a live key and ignores a revoked one", async () => {
    const { key, secret } = await createApiKey(db, { projectId: "p-web", userId: "u-priya", label: "CI" });
    expect(await findKeyBySecret(db, secret)).toEqual({ keyId: key.id, userId: "u-priya", projectId: "p-web" });
    await revokeApiKey(db, key.id);
    expect(await findKeyBySecret(db, secret)).toBeNull();
  });

  it("finds a seeded demo key by its secret", async () => {
    expect(await findKeyBySecret(db, DEMO_KEYS[0].secret)).toMatchObject({ userId: "u-maya", projectId: "p-billing" });
  });

  it("unknown secret returns null", async () => {
    expect(await findKeyBySecret(db, "rk_live_nope")).toBeNull();
  });
});
