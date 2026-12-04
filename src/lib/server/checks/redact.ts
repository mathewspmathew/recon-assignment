/**
 * Removes secrets from a request before it reaches the model or the log
 * (spec: "Safety: remove secrets"). It keeps what kind of secret it was, so a
 * rule like "Secrets live in the vault" can still match.
 *
 * Every pattern is linear in the input length: the whole request is redacted
 * first, and only then cut to MAX_REQUEST_INPUT, so a cut can't split a secret.
 */
export const MAX_REQUEST_INPUT = 20_000;

const SECRET_NAME = /password|passwd|secret|token|api[_-]?key/i;

const PATTERNS: [RegExp, string | ((...m: string[]) => string)][] = [
  // A private key, or one cut off before its end marker: redact to the end.
  [/-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]{0,40}PRIVATE KEY-----|$)/g, "[redacted private key]"],
  // scheme://user:password@host
  [/\b([a-z][a-z0-9+.-]{0,30}:\/\/)[^\s:/@'"]+:[^\s@/'"]+@/gi, "$1[redacted]@"],
  [/\b(sk|pk|rk)_(live|test)_[A-Za-z0-9_]{6,}/g, (_m, a: string, b: string) => `${a}_${b}_[redacted]`],
  [/\b(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{16,}/g, "$1_[redacted]"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "xox-[redacted]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[redacted]"],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{16,}/g, "$1 [redacted]"],
  // NAME=value, NAME: value, "name": "value". Matches whole identifiers only (the
  // lookbehind stops a start in mid-word), then checks the name separately.
  // Quoted values are taken whole, escaped quotes included (up to 1000 chars,
  // which keeps this linear); an unclosed or longer one is redacted to the end of the line;
  // bare values stop at whitespace or & ; , so one pair can't swallow the next.
  [
    /(?<![A-Za-z0-9_-])([A-Za-z_][A-Za-z0-9_-]*)(["']?\s*[=:]\s*)(?!\[redacted)("(?:[^"\\\n]|\\.){0,1000}"|'(?:[^'\\\n]|\\.){0,1000}'|["'][^\n]*|[^\s"'&;,]+)/g,
    (m: string, name: string, sep: string, value: string) => {
      if (!SECRET_NAME.test(name)) return m;
      const q = value[0] === '"' || value[0] === "'" ? value[0] : "";
      return `${name}${sep}${q}[redacted]${q}`;
    },
  ],
];

export function redactSecrets(text: string): string {
  let out = text;
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement as string);
  return out.slice(0, MAX_REQUEST_INPUT);
}
