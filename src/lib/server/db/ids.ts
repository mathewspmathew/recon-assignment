import { randomBytes } from "node:crypto";

/** Short random ids like "c-k3lp0zdw". */
export function newId(prefix: string) {
  return `${prefix}-${randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)}`;
}

export const iso = (d: Date) => d.toISOString();
export const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);
