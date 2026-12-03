/** A file's size as a person says it: 1.1 GB, 820 MB, 361 KB, 12 bytes. */
export function sizeWords(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return bytes === 1 ? "1 byte" : `${bytes} bytes`;
}

/** An exact count, for when two counts that differ by a little must be told apart: 3,144,728 bytes. */
export function exactBytes(bytes: number): string {
  return `${bytes.toLocaleString("en-US")} ${bytes === 1 ? "byte" : "bytes"}`;
}

/** A wait as a person says it: 2 minutes, 30 seconds, 0.15 seconds. */
export function waitWords(ms: number): string {
  if (ms >= 60_000) return `${Math.round(ms / 60_000)} minutes`;
  return ms >= 1000 ? `${Math.round(ms / 1000)} seconds` : `${ms / 1000} seconds`;
}
