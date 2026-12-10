// Quality-risk scoring for frozen seafood on the trusted temperature series.
// Degree-minutes above the limit is the standard way to summarise thermal abuse.
// Thresholds live here so they are easy to cite and tune.

export interface RiskConfig {
  limitC: number; // product must stay at or below this
  bands: { watch: number; atRisk: number; reject: number }; // degree-minutes
  /** Seller payout per band; defaults to PAYOUT_BY_BAND. */
  payout?: Record<RiskBand, number>;
}

/** One agreed payout band, as written into the escrow datum: up to maxDegreeMinutes pays sellerPct. */
export interface PayoutBand {
  maxDegreeMinutes: number;
  sellerPct: number;
}

/**
 * Risk bands that follow the agreement's payout bands, so the dashboard, the
 * insurer view and the escrow all name the same outcome. Expects three bands;
 * anything beyond the third pays 0% (Reject).
 */
export function riskConfigFromBands(bands: PayoutBand[], limitC = -18): RiskConfig {
  const [b0, b1, b2] = bands;
  if (!b0 || !b1 || !b2) return { ...FROZEN_SEAFOOD, limitC };
  return {
    limitC,
    bands: { watch: b0.maxDegreeMinutes, atRisk: b1.maxDegreeMinutes, reject: b2.maxDegreeMinutes },
    payout: { Good: b0.sellerPct, Watch: b1.sellerPct, 'At risk': b2.sellerPct, Reject: 0 },
  };
}

export const FROZEN_SEAFOOD: RiskConfig = {
  limitC: -18,
  bands: { watch: 30, atRisk: 180, reject: 600 },
};

export type RiskBand = 'Good' | 'Watch' | 'At risk' | 'Reject';

export interface RiskResult {
  degreeMinutes: number;
  minutesAbove: number;
  maxC: number | null;
  band: RiskBand;
  /** Share of the escrow paid to the seller under the agreed refund bands. */
  payoutPct: number;
}

export const PAYOUT_BY_BAND: Record<RiskBand, number> = {
  Good: 100,
  Watch: 95,
  'At risk': 70,
  Reject: 0,
};

/** points must be sorted by time; values are trusted temperatures (null = gap). */
export function scoreRisk(
  points: { ts: string; value: number | null }[],
  cfg: RiskConfig = FROZEN_SEAFOOD
): RiskResult {
  let dm = 0;
  let above = 0;
  let maxC: number | null = null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.value === null) continue;
    maxC = maxC === null ? p.value : Math.max(maxC, p.value);
    const next = points[i + 1];
    const minutes = next ? (Date.parse(next.ts) - Date.parse(p.ts)) / 60000 : 0;
    if (p.value > cfg.limitC) {
      dm += (p.value - cfg.limitC) * minutes;
      above += minutes;
    }
  }
  const { watch, atRisk, reject } = cfg.bands;
  // Same boundaries as the escrow: a band covers degree-minutes up to and including its limit.
  const d = Math.round(dm * 10) / 10;
  const band: RiskBand =
    d > reject ? 'Reject' : d > atRisk ? 'At risk' : d > watch ? 'Watch' : 'Good';
  return {
    degreeMinutes: d,
    minutesAbove: Math.round(above),
    maxC,
    band,
    payoutPct: (cfg.payout ?? PAYOUT_BY_BAND)[band],
  };
}
