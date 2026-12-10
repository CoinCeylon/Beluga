import { agree } from './consensus.ts';
import type { NodeId } from './reading.ts';

/** Readings per Midnight proof: the circuit takes a fixed Vector<12, Uint<16>>. */
export const PROOF_BATCH = 12;

export interface ProofBatch {
  index: number; // 0-based
  fromSeq: number;
  toSeq: number;
  fromTs: string;
  toTs: string;
  values: number[]; // trusted temperatures in °C, always PROOF_BATCH long
  real: number; // how many of values are real readings (the last batch may be padded)
  maxC: number;
  provable: boolean; // every value at or below the limit
}

export interface BatchInput {
  node: NodeId;
  seq: number;
  ts: string;
  t_air_c: number;
}

/**
 * Splits the trusted (2-of-3) series of a voyage into the fixed-size batches the
 * Midnight circuit proves. Points without a quorum are left out. A short last
 * batch is padded with its own warmest value, so padding can never hide a warm
 * reading.
 */
export function proofBatches(
  rows: BatchInput[],
  limitC: number,
  size = PROOF_BATCH
): { batches: ProofBatch[]; skipped: number } {
  const bySeq = new Map<number, BatchInput[]>();
  for (const r of rows) {
    if (!bySeq.has(r.seq)) bySeq.set(r.seq, []);
    bySeq.get(r.seq)!.push(r);
  }
  const points = [...bySeq.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([seq, rs]) => ({ seq, p: agree(rs[0].ts, rs) }));
  const trusted = points.filter((x) => x.p.status === 'trusted' && x.p.value !== null);
  const batches: ProofBatch[] = [];
  for (let i = 0; i < trusted.length; i += size) {
    const chunk = trusted.slice(i, i + size);
    const real = chunk.map((x) => x.p.value!);
    const maxC = Math.max(...real);
    const values = [...real, ...Array(size - real.length).fill(maxC)];
    batches.push({
      index: batches.length,
      fromSeq: chunk[0].seq,
      toSeq: chunk[chunk.length - 1].seq,
      fromTs: chunk[0].p.ts,
      toTs: chunk[chunk.length - 1].p.ts,
      values,
      real: real.length,
      maxC,
      provable: maxC <= limitC,
    });
  }
  return { batches, skipped: points.length - trusted.length };
}

/** What a proof run produced, as the CLI writes it and the app shows it. */
export interface MidnightProofRun {
  format: 'beluga-midnight-proofs/1';
  network: string;
  contractAddress: string;
  container: string;
  limitC: number;
  at: string;
  skipped: number;
  batches: (Omit<ProofBatch, 'values'> & { txId: string | null; error?: string })[];
}
