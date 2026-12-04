import { connection } from "next/server";
import { db, newId } from "@/lib/server/db";
import { bad, body, ok } from "@/lib/server/http";
import type { ApiKey } from "@/lib/types";

/** Secrets are shown once, at creation. Lists only ever return a masked form. */
function masked(k: ApiKey): ApiKey {
  return { ...k, key: `${k.key.slice(0, 12)}…${k.key.slice(-4)}` };
}

export async function GET(req: Request) {
  await connection();
  const projectId = new URL(req.url).searchParams.get("projectId");
  const keys = db().keys.filter((k) => !projectId || k.projectId === projectId);
  return ok([...keys].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(masked));
}

function randomKey(projectId: string) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const tail = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `rk_live_${projectId.replace(/^p-/, "").slice(0, 3)}_${tail}`;
}

export async function POST(req: Request) {
  const { projectId, userId, label } = await body<{ projectId?: string; userId?: string; label?: string }>(req);
  const d = db();
  if (!projectId || !d.projects.some((p) => p.id === projectId)) return bad("Pick a project for this key.");
  if (!userId) return bad("Sign in first.");
  const user = d.members.find((m) => m.id === userId);
  const key: ApiKey = {
    id: newId("k"),
    projectId,
    userId,
    label: label?.trim() || `${user?.name.split(" ")[0] ?? "My"}'s key`,
    key: randomKey(projectId),
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  };
  d.keys.push(key);
  return ok(key, 201);
}
