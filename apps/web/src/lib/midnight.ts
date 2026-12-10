import { proofBatches, type MidnightProofRun, type NodeId } from '@beluga/core';
import 'server-only';
import { db } from './db';

type Row = Record<string, unknown>;

function serverBatches(container: string, limitC: number) {
  const rows = (
    db
      .prepare('SELECT node, seq, ts, t_air FROM readings WHERE container=? ORDER BY seq, node')
      .all(container) as Row[]
  ).map((r) => ({
    node: r.node as NodeId,
    seq: r.seq as number,
    ts: r.ts as string,
    t_air_c: r.t_air as number,
  }));
  return proofBatches(rows, limitC).batches;
}

/**
 * Stores a proof run from `pnpm prove`. Every batch it claims as proven must match a batch the
 * server computes from its own signed readings and must be at or below the limit, so a run made
 * from an edited log is refused. The tx ids themselves can be checked on any Midnight Preview explorer.
 */
export function saveProofRun(
  run: MidnightProofRun
): { ok: true; proven: number } | { ok: false; error: string } {
  if (run?.format !== 'beluga-midnight-proofs/1' || !Array.isArray(run.batches))
    return { ok: false, error: 'Not a Beluga Midnight proof run' };
  if (!db.prepare('SELECT 1 FROM nodes WHERE container=?').get(run.container))
    return { ok: false, error: `Unknown container ${run.container}` };
  const mine = new Map(
    serverBatches(run.container, run.limitC).map((b) => [`${b.fromSeq}-${b.toSeq}`, b])
  );
  for (const b of run.batches.filter((x) => x.txId)) {
    const m = mine.get(`${b.fromSeq}-${b.toSeq}`);
    if (!m || m.real !== b.real || Math.abs(m.maxC - b.maxC) > 0.001 || !m.provable) {
      return {
        ok: false,
        error: `Batch ${b.fromSeq}–${b.toSeq} does not match the signed readings on this server`,
      };
    }
    if (!/^[0-9a-f]{16,}$|^dry-run$/.test(String(b.txId)))
      return { ok: false, error: `Bad tx id for batch ${b.fromSeq}–${b.toSeq}` };
  }
  db.prepare(
    'INSERT INTO midnight_proofs (container, json, received_at) VALUES (?,?,?) ON CONFLICT(container) DO UPDATE SET json=excluded.json, received_at=excluded.received_at'
  ).run(run.container, JSON.stringify(run), new Date().toISOString());
  return { ok: true, proven: run.batches.filter((b) => b.txId).length };
}

export interface ProofStatus {
  network: string;
  contract: string;
  at: string;
  total: number; // batches in the voyage so far
  proven: number;
  refused: number; // batches the circuit cannot prove: a reading above the limit
  batches: {
    fromSeq: number;
    toSeq: number;
    fromTs: string;
    toTs: string;
    maxC: number;
    provable: boolean;
    txId: string | null;
  }[];
}

export function proofStatus(container: string, limitC: number): ProofStatus | null {
  const row = db.prepare('SELECT json FROM midnight_proofs WHERE container=?').get(container) as
    Row | undefined;
  if (!row) return null;
  const run = JSON.parse(row.json as string) as MidnightProofRun;
  const all = serverBatches(container, limitC);
  const proved = new Map(
    run.batches.filter((b) => b.txId).map((b) => [`${b.fromSeq}-${b.toSeq}`, b.txId!])
  );
  const batches = all.map((b) => ({
    fromSeq: b.fromSeq,
    toSeq: b.toSeq,
    fromTs: b.fromTs,
    toTs: b.toTs,
    maxC: b.maxC,
    provable: b.provable,
    txId: proved.get(`${b.fromSeq}-${b.toSeq}`) ?? null,
  }));
  return {
    network: run.network,
    contract: run.contractAddress,
    at: run.at,
    total: all.length,
    proven: batches.filter((b) => b.txId).length,
    refused: all.filter((b) => !b.provable).length,
    batches,
  };
}
