const MOST = 500;

const whole = (text: string | null, otherwise: number) => {
  const n = Number.parseInt(text ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : otherwise;
};

/** Which rows a page of the timeline holds. */
export function timelinePage(page: string | null, limit: string | null): { page: number; limit: number; from: number; to: number } {
  const p = whole(page, 1);
  const l = Math.min(MOST, whole(limit, 30));
  return { page: p, limit: l, from: (p - 1) * l, to: p * l - 1 };
}
