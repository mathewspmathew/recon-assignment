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
  // mysql -p<password> (no space between flag and value)
  [/\b(mysql|mysqldump|mariadb)\b([^\n;&|]{0,300}?\s)-p([^\s'"-][^\s'"]*)/g, "$1$2-p[redacted]"],
];

/**
 * NAME=value, NAME: value, "name": "value", --flag=value, --flag value. Finds whole identifiers followed by
 * a separator (the lookbehind stops a start in mid-word, keeping this linear),
 * and only for a secret-looking name takes the value: a quoted one whole (escaped
 * quotes included), an unclosed one to the end of the line, a bare one up to
 * whitespace or & ; ,. A harmless name never consumes its value, so it can't
 * hide a secret that follows it.
 */
const NAME_SEP = /(?<![A-Za-z0-9_-])(-{0,2}[A-Za-z_][A-Za-z0-9_-]*)(["']?\s*[=:]\s*|[ \t]+)/g;
const VALUE = /(?!\[redacted)("(?:[^"\\\n]|\\.){0,1000}"|'(?:[^'\\\n]|\\.){0,1000}'|["'][^\n]*|[^\s"'&;,]+)/y;

function redactNamedValues(text: string): string {
  let out = "";
  let last = 0;
  NAME_SEP.lastIndex = 0;
  for (let m = NAME_SEP.exec(text); m; m = NAME_SEP.exec(text)) {
    if (!SECRET_NAME.test(m[1])) continue;
    // A space separates a value only for a command-line flag (--token X), not in prose.
    if (!/[=:]/.test(m[2]) && !m[1].startsWith("-")) continue;
    const start = m.index + m[0].length;
    VALUE.lastIndex = start;
    const v = VALUE.exec(text);
    if (!v) continue;
    const q = v[1][0] === '"' || v[1][0] === "'" ? v[1][0] : "";
    out += `${text.slice(last, start)}${q}[redacted]${q}`;
    last = start + v[1].length;
    NAME_SEP.lastIndex = last;
  }
  return out + text.slice(last);
}

/** Redacts, then cuts to `maxLength` (pass Infinity to keep the full text). */
export function redactSecrets(text: string, maxLength = MAX_REQUEST_INPUT): string {
  let out = text;
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement as string);
  return redactNamedValues(out).slice(0, maxLength);
}
