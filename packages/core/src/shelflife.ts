// Shelf-life prediction with the time-temperature tolerance (TTT) idea used for
// frozen food: each hour at temperature T uses up 1 / HQL(T) of the product's
// high-quality life. HQL values below are demo figures for frozen tuna loins,
// interpolated on a log scale; replace them with the buyer's spec.
const HQL_DAYS: [number, number][] = [
  [-30, 720],
  [-24, 540],
  [-18, 365],
  [-15, 240],
  [-12, 150],
  [-9, 80],
  [-5, 30],
  [0, 7],
  [5, 2],
];

export function hqlDays(t: number): number {
  if (t <= HQL_DAYS[0][0]) return HQL_DAYS[0][1];
  for (let i = 1; i < HQL_DAYS.length; i++) {
    const [t1, d1] = HQL_DAYS[i];
    if (t <= t1) {
      const [t0, d0] = HQL_DAYS[i - 1];
      const f = (t - t0) / (t1 - t0);
      return Math.exp(Math.log(d0) + f * (Math.log(d1) - Math.log(d0)));
    }
  }
  return HQL_DAYS.at(-1)![1];
}

export interface ShelfLife {
  usedPct: number; // share of high-quality life used during the voyage
  daysLeftAtMinus18: number; // remaining life if stored at -18 °C from now
  extraLossDays: number; // life lost compared with a perfect -18 °C voyage of the same length
}

export function predictShelfLife(
  points: { ts: string; value: number | null }[],
  startDays = 365
): ShelfLife {
  let used = 0,
    hours = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const v = points[i].value;
    if (v === null) continue;
    const h = (Date.parse(points[i + 1].ts) - Date.parse(points[i].ts)) / 3600000;
    used += h / 24 / hqlDays(v);
    hours += h;
  }
  const usedFrac = Math.min(1, used * (365 / startDays));
  const ideal = hours / 24 / hqlDays(-18);
  return {
    usedPct: Math.round(usedFrac * 1000) / 10,
    daysLeftAtMinus18: Math.max(0, Math.round((1 - usedFrac) * hqlDays(-18))),
    extraLossDays: Math.max(0, Math.round((used - ideal) * hqlDays(-18))),
  };
}
