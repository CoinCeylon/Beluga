import { detectAlerts, FROZEN_SEAFOOD, predictShelfLife, scoreRisk } from '@beluga/core';
import 'server-only';
import { db } from './db';
import { reeferLatest } from './reefer';
import { agreedProduct, riskConfig } from './terms';

type Row = Record<string, unknown>;

export function containerSnapshot(container: string, limit = 400) {
  const nodes = db
    .prepare('SELECT node, pubkey FROM nodes WHERE container=? ORDER BY node')
    .all(container) as Row[];
  const trusted = (
    db
      .prepare(
        'SELECT seq, ts, value, status, agreeing, outliers FROM trusted WHERE container=? ORDER BY seq DESC LIMIT ?'
      )
      .all(container, limit) as Row[]
  ).reverse();
  const minSeq = (trusted[0]?.seq as number) ?? 0;
  const readings = db
    .prepare(
      'SELECT node, seq, ts, t_air, t_probe, rh, case_c, door, tilt, lat, lon, sig_ok, chain_ok FROM readings WHERE container=? AND seq>=? ORDER BY seq'
    )
    .all(container, minSeq) as Row[];
  const all = db
    .prepare('SELECT ts, value FROM trusted WHERE container=? ORDER BY seq')
    .all(container) as { ts: string; value: number | null }[];
  const cfg = riskConfig(container);
  const risk = scoreRisk(all, cfg);
  const shelf = predictShelfLife(all);
  const totals = db
    .prepare(
      'SELECT COUNT(*) n, SUM(sig_ok) sig, SUM(chain_ok) chain FROM readings WHERE container=?'
    )
    .get(container) as Row;
  const att = db
    .prepare('SELECT COUNT(*) n, SUM(ok) ok FROM attestations WHERE container=?')
    .get(container) as Row;
  const perNode = db
    .prepare(
      `SELECT r.node, r.seq, r.ts, r.t_air, r.t_probe, r.case_c, r.sig_ok, r.chain_ok, r.hash,
      (SELECT COUNT(*) FROM attestations a WHERE a.container=r.container AND a.node=r.node AND a.seq=r.seq AND a.ok=1) AS attested
    FROM readings r WHERE r.container=? AND r.seq=(SELECT MAX(seq) FROM readings WHERE container=r.container AND node=r.node)`
    )
    .all(container) as Row[];
  const events = db
    .prepare(
      'SELECT id, ts, kind, node, detail FROM events WHERE container=? ORDER BY id DESC LIMIT 30'
    )
    .all(container) as Row[];
  const last = readings.at(-1);
  const sat = db
    .prepare('SELECT json, nodes, bytes FROM sat_pings WHERE container=? ORDER BY t DESC LIMIT 1')
    .get(container) as Row | undefined;
  const satAgg = db
    .prepare('SELECT COUNT(*) n, SUM(bytes) b FROM sat_pings WHERE container=?')
    .get(container) as Row;
  const satellite = sat
    ? {
        last: {
          ...JSON.parse(sat.json as string),
          sigs: undefined,
          nodes: sat.nodes as string,
          bytes: Number(sat.bytes),
        },
        count: Number(satAgg.n),
        totalBytes: Number(satAgg.b),
      }
    : null;
  const alerts = detectAlerts({
    limitC: FROZEN_SEAFOOD.limitC,
    trusted: trusted as never,
    readings: readings as never,
  });
  return {
    container,
    limitC: FROZEN_SEAFOOD.limitC,
    agreed: agreedProduct(container),
    nodes,
    perNode,
    trusted,
    readings,
    risk,
    shelf,
    position: last ? { lat: last.lat, lon: last.lon, ts: last.ts } : null,
    totals: {
      readings: Number(totals.n ?? 0),
      sigOk: Number(totals.sig ?? 0),
      chainOk: Number(totals.chain ?? 0),
      attestations: Number(att.n ?? 0),
      attestOk: Number(att.ok ?? 0),
    },
    alerts,
    satellite,
    events,
    reefer: reeferLatest(container),
  };
}

export function verifyReading(container: string, node: string, seq: number, hash: string) {
  const r = db
    .prepare(
      'SELECT node, seq, ts, t_air, t_probe, door, lat, lon, hash, sig_ok, chain_ok FROM readings WHERE container=? AND node=? AND seq=?'
    )
    .get(container, node, seq) as Row | undefined;
  const attested = db
    .prepare('SELECT by_node FROM attestations WHERE container=? AND node=? AND seq=? AND ok=1')
    .all(container, node, seq) as Row[];
  const trusted = db
    .prepare('SELECT value, status, agreeing, outliers FROM trusted WHERE container=? AND seq=?')
    .get(container, seq) as Row | undefined;
  const pubkey = db
    .prepare('SELECT pubkey FROM nodes WHERE container=? AND node=?')
    .get(container, node) as Row | undefined;
  const anchors = db
    .prepare(
      'SELECT stage, report_hash, anchor_tx FROM handovers WHERE container=? AND anchor_tx IS NOT NULL ORDER BY id'
    )
    .all(container) as Row[];
  const sealed = db
    .prepare("SELECT report FROM handovers WHERE container=? AND stage='sealed'")
    .get(container) as Row | undefined;
  const sealNo = sealed?.report
    ? ((JSON.parse(sealed.report as string).seal_no as string | undefined) ?? null)
    : null;
  const agreement = db
    .prepare(
      "SELECT lock_tx, settle_tx, json_extract(terms, '$.witnessLevel') AS witness_level FROM agreements WHERE container=?"
    )
    .get(container) as Row | undefined;
  const all = db
    .prepare('SELECT ts, value FROM trusted WHERE container=? AND seq<=? ORDER BY seq')
    .all(container, seq) as { ts: string; value: number | null }[];
  return {
    found: !!r,
    matches: !!r && r.hash === hash,
    reading: r ?? null,
    attestedBy: attested.map((a) => a.by_node as string),
    trusted: trusted ?? null,
    pubkey: (pubkey?.pubkey as string) ?? null,
    riskSoFar: scoreRisk(all, riskConfig(container)),
    anchors,
    sealNo,
    agreement: agreement ?? null,
  };
}

export type Snapshot = ReturnType<typeof containerSnapshot>;
