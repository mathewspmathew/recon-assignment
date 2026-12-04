import { createHash, timingSafeEqual } from "node:crypto";
import { bad } from "./http";

/**
 * Public-deploy protection while there's no real auth: when RECON_ADMIN_PASSCODE
 * is set, routes that create keys, change rules or reset the demo need the
 * header x-recon-passcode. Unset (local dev), nothing is required.
 */
export const passcodeRequired = () => Boolean(process.env.RECON_ADMIN_PASSCODE);

const digest = (s: string) => createHash("sha256").update(s).digest();

export function passcodeMatches(given: string | null | undefined): boolean {
  const expected = process.env.RECON_ADMIN_PASSCODE;
  if (!expected) return true;
  return typeof given === "string" && timingSafeEqual(digest(given), digest(expected));
}

/** A 401 response when the passcode is required and missing or wrong, else null. */
export function requirePasscode(req: Request): Response | null {
  return passcodeMatches(req.headers.get("x-recon-passcode")) ? null : bad("This action needs the Recon passcode.", 401);
}
