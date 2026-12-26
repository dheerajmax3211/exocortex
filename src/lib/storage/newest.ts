/** A slice of a list that runs oldest first. When a limit leaves something out, it is the oldest, never what was just kept. */
export function newestWithin<T>(oldestFirst: T[], opts?: { limit?: number; offset?: number }): T[] {
  const end = oldestFirst.length - (opts?.offset ?? 0);
  return oldestFirst.slice(Math.max(0, end - (opts?.limit ?? oldestFirst.length)), Math.max(0, end));
}
