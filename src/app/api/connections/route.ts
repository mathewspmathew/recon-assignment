import { connection } from "next/server";
import { db } from "@/lib/server/db";
import { ok } from "@/lib/server/http";

/** Recent MCP calls, newest first. The MCP route appends to this in the backend phase. */
export async function GET(req: Request) {
  await connection();
  const keyId = new URL(req.url).searchParams.get("keyId");
  const list = db().connections.filter((c) => !keyId || c.keyId === keyId);
  return ok([...list].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20));
}
