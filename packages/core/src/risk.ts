// Quality-risk scoring for frozen seafood on the trusted temperature series.
// Degree-minutes above the limit is the standard way to summarise thermal abuse.
// Thresholds live here so they are easy to cite and tune.

export interface RiskConfig {
  limitC: number; // product must stay at or below this
  bands: { watch: number; atRisk: number; reject: number }; // degree-minutes
}

export const FROZEN_SEAFOOD: RiskConfig = {
  limitC: -18,
  bands: { watch: 30, atRisk: 180, reject: 600 },
};

export type RiskBand = "Good" | "Watch" | "At risk" | "Reject";

export interface RiskResult {
  degreeMinutes: number;
  minutesAbove: number;
  maxC: number | null;
  band: RiskBand;
  /** Share of the escrow paid to the seller under the agreed refund bands. */
  payoutPct: number;
}

export const PAYOUT_BY_BAND: Record<RiskBand, number> = { Good: 100, Watch: 95, "At risk": 70, Reject: 0 };

/** points must be sorted by time; values are trusted temperatures (null = gap). */
export function scoreRisk(points: { ts: string; value: number | null }[], cfg: RiskConfig = FROZEN_SEAFOOD): RiskResult {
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
  const band: RiskBand = dm >= reject ? "Reject" : dm >= atRisk ? "At risk" : dm >= watch ? "Watch" : "Good";
  return { degreeMinutes: Math.round(dm * 10) / 10, minutesAbove: Math.round(above), maxC, band, payoutPct: PAYOUT_BY_BAND[band] };
}
