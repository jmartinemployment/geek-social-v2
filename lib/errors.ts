/**
 * The sentence to show for any failure. An Error with no message still says what it is, and one that wraps a cause (a fetch
 * that "failed" because the connection was refused) says the cause too, so the sentence names what actually went wrong.
 */
export function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const text = err.message || err.name;
  const cause = err.cause instanceof Error ? err.cause.message || err.cause.name : null;
  return cause && !text.includes(cause) ? `${text} (${cause})` : text;
}
