import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { body, ok } from "@/lib/server/http";
import { getSettings, updateSettings } from "@/lib/server/repo/org";

export async function GET() {
  await connection();
  return ok(await getSettings(getDb()));
}

export async function PATCH(req: Request) {
  const { orgName } = await body<{ orgName?: string }>(req);
  return ok(await updateSettings(getDb(), { orgName }));
}
