/** The cookies a response sets (not the ones it clears), as a Cookie request header. */
export function cookieHeaderFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .filter((line) => !/max-age=0/i.test(line))
    .map((line) => line.split(";")[0])
    .join("; ");
}

/** The names of the cookies a response clears. */
export function clearedCookies(response: Response): string[] {
  return response.headers
    .getSetCookie()
    .filter((line) => /max-age=0/i.test(line))
    .map((line) => line.split("=")[0]);
}

/** A cookie reader over a Cookie header, as the session functions take one. */
export function jarFrom(header: string): { get(name: string): { value: string } | undefined } {
  const jar = new Map(
    header
      .split("; ")
      .filter(Boolean)
      .map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)]),
  );
  return { get: (name) => (jar.has(name) ? { value: jar.get(name)! } : undefined) };
}
