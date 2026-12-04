/**
 * Removes secrets from a request before it reaches the model or the log
 * (spec: "Safety: remove secrets"). It keeps what kind of secret it was, so a
 * rule like "Secrets live in the vault" can still match.
 */
const RULES: [RegExp, string | ((...m: string[]) => string)][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted private key]"],
  // scheme://user:password@host
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s:/@'"]+:[^\s@/'"]+@/gi, "$1[redacted]@"],
  [/\b(sk|pk|rk)_(live|test)_[A-Za-z0-9_]{6,}/g, (_m, a: string, b: string) => `${a}_${b}_[redacted]`],
  [/\b(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{16,}/g, "$1_[redacted]"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "xox-[redacted]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[redacted]"],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{16,}/g, "$1 [redacted]"],
  // NAME=value / NAME: value for secret-looking names
  // Bounded quantifiers keep this linear (an unbounded name part backtracks quadratically).
  [/\b([A-Za-z_]{0,40}(?:password|passwd|secret|token|api[_-]?key)[A-Za-z_]{0,40})([ \t]{0,5}[=:][ \t]{0,5})(?!\[redacted)["']?[^\s"']{4,200}["']?/gi, "$1$2[redacted]"],
];

/** Longer requests are cut first; the model only ever sees the first 4000 characters. */
export const MAX_REQUEST_INPUT = 20_000;

export function redactSecrets(text: string): string {
  let out = text.slice(0, MAX_REQUEST_INPUT);
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement as string);
  return out;
}
