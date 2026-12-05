/** Where a person lands after signing in when no safe place was asked for: the dashboard, not the public home page. */
export const DEFAULT_RETURN_TO = "/dashboard";

/**
 * Where to send a person after sign-in: a path inside this app, or the app's own first page.
 *
 * The value arrives in a query string, so it is untrusted. Only a single-slash local path is kept; an absolute address, a
 * protocol-relative "//host", a backslash form, a control character, or a path back into the sign-in routes (which would
 * loop) all become `DEFAULT_RETURN_TO`.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || value.length > 2048) return DEFAULT_RETURN_TO;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return DEFAULT_RETURN_TO;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return DEFAULT_RETURN_TO;
  }
  if (value === "/api/auth" || value.startsWith("/api/auth/")) return DEFAULT_RETURN_TO;
  return value;
}
