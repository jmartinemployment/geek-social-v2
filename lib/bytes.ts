/** A size as people read one: bytes in decimal units (a 1 GB file is 1,000,000,000 bytes), as GeekAPI and Caddy count them. */
export function bytesWords(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "an unknown size";
  const units = ["bytes", "KB", "MB", "GB", "TB"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  if (unit === 0) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, "")} ${units[unit]}`;
}
