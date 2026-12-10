import { agree } from './consensus.ts';
import { blake2b256Hex, hexToBytes } from './crypto.ts';
import type { VoyageSummary } from './plutus.ts';
import type { NodeId } from './reading.ts';
import { FROZEN_SEAFOOD, scoreRisk, type RiskConfig } from './risk.ts';

export interface SummaryInput {
  node: NodeId;
  seq: number;
  ts: string;
  t_air_c: number;
  hash: string;
}

/** Commitment to every reading hash, ordered by (seq, node). */
export function readingsRoot(rows: { seq: number; node: string; hash: string }[]): string {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq || a.node.localeCompare(b.node));
  return blake2b256Hex(hexToBytes(sorted.map((r) => r.hash).join('')));
}

/**
 * The voyage summary the nodes sign for the escrow. Each node recomputes it
 * from its own copy of the log and signs only if it matches, so the server
 * cannot change the outcome.
 */
export function voyageSummary(
  container: string,
  rows: SummaryInput[],
  cfg: RiskConfig = FROZEN_SEAFOOD
): VoyageSummary {
  const bySeq = new Map<number, SummaryInput[]>();
  for (const r of rows) {
    if (!bySeq.has(r.seq)) bySeq.set(r.seq, []);
    bySeq.get(r.seq)!.push(r);
  }
  const points = [...bySeq.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, rs]) => agree(rs[0].ts, rs));
  const risk = scoreRisk(points, cfg);
  return {
    container,
    readingsRoot: readingsRoot(rows),
    degreeMinutes: Math.round(risk.degreeMinutes),
    maxTempCenti: Math.round((risk.maxC ?? cfg.limitC) * 100),
    count: rows.length,
  };
}
