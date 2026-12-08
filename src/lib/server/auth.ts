import type { Tool } from "@/lib/types";
import { getDb, type Db } from "./db/client";
import { findKeyBySecret } from "./repo/keys";

/** Who is calling the MCP server or a hook, resolved from their API key. */
export type Caller = { keyId: string; userId: string; projectId: string; tool: Tool };

export function detectTool(userAgent: string | null): Tool {
  const ua = userAgent ?? "";
  if (/claude-code|claude-cli/i.test(ua)) return "Claude Code";
  if (/cursor/i.test(ua)) return "Cursor";
  if (/codex/i.test(ua)) return "Codex";
  return "Claude Code";
}

export function bearerToken(req: Request): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "");
  return m ? m[1] : null;
}

/** Null for a missing, unknown or revoked key. Never logs the key. */
export async function callerFromRequest(req: Request, db: Db = getDb()): Promise<Caller | null> {
  const secret = bearerToken(req);
  if (!secret) return null;
  const key = await findKeyBySecret(db, secret);
  if (!key) return null;
  return { ...key, tool: detectTool(req.headers.get("user-agent")) };
}
