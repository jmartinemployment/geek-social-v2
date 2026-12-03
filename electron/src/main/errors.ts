/** The system's code for a failure (ENOENT, ECONNRESET), or "unknown" when it has none. Never its message, which can hold a path. */
export function codeOf(err: unknown): string {
  const code = err && typeof err === "object" ? (err as { code?: unknown }).code : null;
  return typeof code === "string" ? code : "unknown";
}
