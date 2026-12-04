import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { ApiKey, Connection, Tool } from "@/lib/types";
import type { Db } from "../db/client";
import { iso, isoOrNull, newId } from "../db/ids";
import { apiKeys, connections, members } from "../db/schema";

/** Keys are stored only as SHA-256 hashes; the secret is shown once, at creation. */
export const hashKey = (secret: string) => createHash("sha256").update(secret).digest("hex");
export const previewKey = (secret: string) => `${secret.slice(0, 12)}…${secret.slice(-4)}`;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function randomSecret(projectId: string) {
  const tail = Array.from(randomBytes(24), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `rk_live_${projectId.replace(/^p-/, "").slice(0, 3)}_${tail}`;
}

type KeyRow = typeof apiKeys.$inferSelect;
const toApiKey = (k: KeyRow, key: string): ApiKey => ({
  id: k.id,
  projectId: k.projectId,
  userId: k.userId,
  label: k.label,
  key,
  createdAt: iso(k.createdAt),
  lastUsedAt: isoOrNull(k.lastUsedAt),
});

export async function createApiKey(db: Db, input: { projectId: string; userId: string; label?: string }): Promise<{ key: ApiKey; secret: string }> {
  const secret = randomSecret(input.projectId);
  let label = input.label?.trim();
  if (!label) {
    const [user] = await db.select({ name: members.name }).from(members).where(eq(members.id, input.userId));
    label = `${user?.name.split(" ")[0] ?? "My"}'s key`;
  }
  const [row] = await db
    .insert(apiKeys)
    .values({ id: newId("k"), projectId: input.projectId, userId: input.userId, label, keyHash: hashKey(secret), keyPreview: previewKey(secret) })
    .returning();
  return { key: toApiKey(row, secret), secret };
}

/** Live keys, newest first. `key` is the masked preview. */
export async function listApiKeys(db: Db, projectId?: string): Promise<ApiKey[]> {
  const where = projectId ? and(isNull(apiKeys.revokedAt), eq(apiKeys.projectId, projectId)) : isNull(apiKeys.revokedAt);
  const rows = await db.select().from(apiKeys).where(where).orderBy(desc(apiKeys.createdAt));
  return rows.map((k) => toApiKey(k, k.keyPreview));
}

export async function revokeApiKey(db: Db, id: string): Promise<void> {
  await db.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, id));
}

/** Looks a bearer secret up by its hash. Revoked keys never match. */
export async function findKeyBySecret(db: Db, secret: string): Promise<{ keyId: string; userId: string; projectId: string } | null> {
  if (!secret) return null;
  const [row] = await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.keyHash, hashKey(secret)), isNull(apiKeys.revokedAt)))
    .returning({ keyId: apiKeys.id, userId: apiKeys.userId, projectId: apiKeys.projectId });
  return row ?? null;
}

export async function logConnection(db: Db, input: { keyId: string; tool: Tool; method: string }): Promise<void> {
  await db.insert(connections).values({ id: newId("cn"), ...input });
}

/** Recent MCP calls, newest first. */
export async function listConnections(db: Db, keyId?: string): Promise<Connection[]> {
  const rows = await db
    .select()
    .from(connections)
    .where(keyId ? eq(connections.keyId, keyId) : undefined)
    .orderBy(desc(connections.at))
    .limit(20);
  return rows.map((c) => ({ id: c.id, keyId: c.keyId, tool: c.tool, method: c.method, at: iso(c.at) }));
}
