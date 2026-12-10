import type { NodeId, Reading } from './reading.ts';

export const AGREE_TOLERANCE_C = 1.5;

export interface TrustedPoint {
  ts: string;
  value: number | null; // trusted air temperature, null if no quorum
  agreeing: NodeId[];
  outliers: NodeId[];
  status: 'trusted' | 'provisional' | 'disagreement';
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * 2-of-3 agreement for one time bucket. If at least two nodes agree within the
 * tolerance, the median of the agreeing nodes is the trusted value and any node
 * outside that group is an outlier.
 */
export function agree(
  ts: string,
  readings: Pick<Reading, 'node' | 't_air_c'>[],
  tol = AGREE_TOLERANCE_C
): TrustedPoint {
  if (readings.length === 0)
    return { ts, value: null, agreeing: [], outliers: [], status: 'disagreement' };
  if (readings.length === 1) {
    return {
      ts,
      value: readings[0].t_air_c,
      agreeing: [readings[0].node],
      outliers: [],
      status: 'provisional',
    };
  }
  // Largest group of readings all within tol of each other's median.
  let best: typeof readings = [];
  for (const anchor of readings) {
    const group = readings.filter((r) => Math.abs(r.t_air_c - anchor.t_air_c) <= tol);
    if (group.length > best.length) best = group;
  }
  if (best.length < 2) {
    return {
      ts,
      value: null,
      agreeing: [],
      outliers: readings.map((r) => r.node),
      status: 'disagreement',
    };
  }
  const agreeing = best.map((r) => r.node);
  return {
    ts,
    value: Math.round(median(best.map((r) => r.t_air_c)) * 100) / 100,
    agreeing,
    outliers: readings.filter((r) => !agreeing.includes(r.node)).map((r) => r.node),
    status: 'trusted',
  };
}
