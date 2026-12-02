/** A time in a video as people read one: minutes and seconds, with hours once it has them (0:07, 1:35, 1:02:09). */
export function clockWords(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "an unknown time";
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}
