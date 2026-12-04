import { connection } from "next/server";
import { bad, body, ok } from "@/lib/server/http";
import { passcodeMatches, passcodeRequired } from "@/lib/server/passcode";

/** Whether this deploy needs a passcode (the login page asks for it once). */
export async function GET() {
  await connection();
  return ok({ required: passcodeRequired() });
}

/** Checks a passcode without doing anything else. */
export async function POST(req: Request) {
  const { passcode } = await body<{ passcode?: string }>(req);
  if (!passcodeMatches(passcode)) return bad("That passcode isn't right.", 401);
  return ok({ ok: true });
}
