import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { ok } from "@/lib/server/http";
import { listConnections } from "@/lib/server/repo/keys";

/** Recent MCP calls, newest first. */
export async function GET(req: Request) {
  await connection();
  const keyId = new URL(req.url).searchParams.get("keyId");
  return ok(await listConnections(getDb(), keyId ?? undefined));
}
