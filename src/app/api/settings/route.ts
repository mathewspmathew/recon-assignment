import { connection } from "next/server";
import { db } from "@/lib/server/db";
import { body, ok } from "@/lib/server/http";

export async function GET() {
  await connection();
  return ok(db().settings);
}

export async function PATCH(req: Request) {
  const { orgName } = await body<{ orgName?: string }>(req);
  if (orgName?.trim()) db().settings.orgName = orgName.trim();
  return ok(db().settings);
}
