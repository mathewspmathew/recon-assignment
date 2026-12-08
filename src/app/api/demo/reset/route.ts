import { getDb } from "@/lib/server/db/client";
import { resetDatabase } from "@/lib/server/db/seed";
import { ok } from "@/lib/server/http";
import { requirePasscode } from "@/lib/server/passcode";

export async function POST(req: Request) {
  const denied = requirePasscode(req);
  if (denied) return denied;
  await resetDatabase(getDb());
  return ok({ reset: true });
}
