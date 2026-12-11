import { canonicalBytes } from './canonical.ts';
import { blake2b256Hex } from './crypto.ts';
import type { VoyageSummary } from './plutus.ts';
import { FROZEN_SEAFOOD, scoreRisk, type RiskConfig } from './risk.ts';
import { readingsRoot } from './summary.ts';

// The witness ladder: which record decides the payout. Every level gets the same agreement, fingerprint handovers,
// Cardano anchors and evidence file; only the source of the temperature record, and how far you must trust it,
// changes. Levels 0 to 2 use data the shipment already has. Level 3 adds Beluga's three signed sensors.
export type WitnessLevel = 0 | 1 | 2 | 3;

export const WITNESS_LEVELS: Record<
  WitnessLevel,
  { name: string; source: string; trust: string; strength: string }
> = {
  0: {
    name: 'Manual readings',
    source: 'Crew reads the reefer display; another company countersigns each reading',
    trust: 'the crew and the countersigning company',
    strength: 'Weakest',
  },
  1: {
    name: 'USB data logger',
    source: 'Logger file uploaded at the destination, hashed on arrival',
    trust: 'whoever handled and uploaded the logger',
    strength: 'Medium',
  },
  2: {
    name: 'Reefer telematics',
    source: "The reefer unit's own supply and return air, sent by the carrier's platform",
    trust: "the carrier's platform",
    strength: 'Medium-high',
  },
  3: {
    name: 'Beluga sensors',
    source: 'Three signed, chained, countersigned sensors in the cargo, 2 of 3 must agree',
    trust: 'no single party, Beluga included',
    strength: 'Strongest',
  },
};

export const isWitnessLevel = (x: unknown): x is WitnessLevel =>
  x === 0 || x === 1 || x === 2 || x === 3;

/** Which reefer_telemetry sources count as the record at a given level (levels 0 to 2). */
export function witnessSourceMatches(level: WitnessLevel, source: string): boolean {
  if (level === 0) return source === 'manual:countersigned';
  if (level === 1) return source.startsWith('logger:');
  if (level === 2) return !source.startsWith('logger:') && !source.startsWith('manual:');
  return false;
}

/** At levels 0 to 2 the escrow's three keys are these, in this order; any two must sign the summary. */
export const WITNESS_SIGNERS = ['bridge', 'forwarder', 'buyer'] as const;
export type WitnessSigner = (typeof WITNESS_SIGNERS)[number];

export interface WitnessRow {
  source: string;
  ts: string;
  temp_c: number;
}

/** Each row of the record is hashed, so the summary commits to exactly the rows it was computed from. */
export const witnessRowHash = (r: WitnessRow) =>
  blake2b256Hex(canonicalBytes({ source: r.source, temp_c: r.temp_c, ts: r.ts }));

/**
 * The voyage summary at levels 0 to 2, in the same shape the escrow checks at level 3. Each row is one reading
 * from the agreed source (return air, or supply air when there is no return air).
 */
export function witnessSummary(
  container: string,
  rows: WitnessRow[],
  cfg: RiskConfig = FROZEN_SEAFOOD
): VoyageSummary {
  const sorted = [...rows].sort(
    (a, b) => a.ts.localeCompare(b.ts) || a.source.localeCompare(b.source)
  );
  const risk = scoreRisk(
    sorted.map((r) => ({ ts: r.ts, value: r.temp_c })),
    cfg
  );
  return {
    container,
    readingsRoot: readingsRoot(
      sorted.map((r, i) => ({ seq: i, node: r.source, hash: witnessRowHash(r) }))
    ),
    degreeMinutes: Math.round(risk.degreeMinutes),
    maxTempCenti: Math.round((risk.maxC ?? cfg.limitC) * 100),
    count: sorted.length,
  };
}
