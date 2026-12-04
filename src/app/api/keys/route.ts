import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { requirePasscode } from "@/lib/server/passcode";
import { bad, body, ok } from "@/lib/server/http";
import { createApiKey, listApiKeys } from "@/lib/server/repo/keys";
import { listMembers, projectExists } from "@/lib/server/repo/org";

/** Secrets are shown once, at creation. Lists only ever return a masked form. */
export async function GET(req: Request) {
  await connection();
  const projectId = new URL(req.url).searchParams.get("projectId");
  return ok(await listApiKeys(getDb(), projectId ?? undefined));
}

export async function POST(req: Request) {
  const denied = requirePasscode(req);
  if (denied) return denied;
  const { projectId, userId, label } = await body<{ projectId?: string; userId?: string; label?: string }>(req);
  const db = getDb();
  if (!projectId || !(await projectExists(db, projectId))) return bad("Pick a project for this key.");
  if (!userId || !(await listMembers(db)).some((m) => m.id === userId)) return bad("Sign in first.");
  const { key } = await createApiKey(db, { projectId, userId, label });
  return ok(key, 201);
}
