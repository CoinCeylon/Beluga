import type { Attestation, EvidencePack, NodeId, Reading } from '@beluga/core';
import 'server-only';
import { db } from './db';

type Row = Record<string, unknown>;

/** Everything needed to re-check a voyage offline: signed readings, countersignatures, summary, handovers, escrow txs. */
export function evidencePack(container: string): EvidencePack {
  const nodes = Object.fromEntries(
    (
      db
        .prepare('SELECT node, pubkey FROM nodes WHERE container=? ORDER BY node')
        .all(container) as Row[]
    ).map((n) => [n.node, n.pubkey])
  );
  const readings = (
    db
      .prepare('SELECT * FROM readings WHERE container=? ORDER BY seq, node')
      .all(container) as Row[]
  ).map((r) => {
    // Rebuild the exact object the node signed.
    const out: Reading = {
      v: 1,
      container,
      node: r.node as NodeId,
      seq: r.seq as number,
      ts: r.ts as string,
      t_air_c: r.t_air as number,
      t_probe_c: r.t_probe as number,
      rh: r.rh as number,
      case_c: r.case_c as number,
      door: r.door === 1,
      tilt_deg: r.tilt as number,
      prev: r.prev as string,
      sig: r.sig as string,
    };
    if (r.lat !== null) out.lat = r.lat as number;
    if (r.lon !== null) out.lon = r.lon as number;
    return out;
  });
  const attestations = (
    db
      .prepare('SELECT * FROM attestations WHERE container=? ORDER BY seq, node, by_node')
      .all(container) as Row[]
  ).map((a): Attestation => ({
    container,
    by: a.by_node as NodeId,
    node: a.node as NodeId,
    seq: a.seq as number,
    hash: a.hash as string,
    sig: a.sig as string,
  }));
  const s = db.prepare('SELECT summary, sigs FROM summaries WHERE container=?').get(container) as
    Row | undefined;
  const handovers = (
    db
      .prepare(
        'SELECT stage, report, report_hash, anchor_tx FROM handovers WHERE container=? ORDER BY id'
      )
      .all(container) as Row[]
  ).map((h) => ({
    stage: h.stage as string,
    report: h.report ? JSON.parse(h.report as string) : null,
    reportHash: (h.report_hash as string) ?? null,
    anchorTx: (h.anchor_tx as string) ?? null,
  }));
  const a = db
    .prepare('SELECT terms, lock_tx, settle_tx FROM agreements WHERE container=?')
    .get(container) as Row | undefined;
  return {
    format: 'beluga-evidence/1',
    container,
    generatedAt: new Date().toISOString(),
    nodes,
    readings,
    attestations,
    summary: s
      ? { summary: JSON.parse(s.summary as string), sigs: JSON.parse(s.sigs as string) }
      : null,
    handovers,
    agreement: a
      ? {
          terms: JSON.parse(a.terms as string),
          lockTx: (a.lock_tx as string) ?? null,
          settleTx: (a.settle_tx as string) ?? null,
        }
      : null,
    secondWitness: (
      db
        .prepare(
          'SELECT source, ts, supply_c, return_c, setpoint_c, alarms FROM reefer_telemetry WHERE container=? ORDER BY source, ts'
        )
        .all(container) as Row[]
    ).map((r) => ({
      source: String(r.source),
      ts: String(r.ts),
      supply_c: r.supply_c as number | null,
      return_c: r.return_c as number | null,
      setpoint_c: r.setpoint_c as number | null,
      alarms: JSON.parse(String(r.alarms)),
    })),
  };
}
