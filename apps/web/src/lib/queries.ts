import "server-only";
import { scoreRisk, FROZEN_SEAFOOD } from "@beluga/core";
import { db } from "./db";

type Row = Record<string, unknown>;

export function containerSnapshot(container: string, limit = 400) {
  const nodes = db.prepare("SELECT node, pubkey FROM nodes WHERE container=? ORDER BY node").all(container) as Row[];
  const trusted = (db.prepare("SELECT seq, ts, value, status, agreeing, outliers FROM trusted WHERE container=? ORDER BY seq DESC LIMIT ?").all(container, limit) as Row[]).reverse();
  const minSeq = (trusted[0]?.seq as number) ?? 0;
  const readings = db.prepare("SELECT node, seq, ts, t_air, t_probe, rh, case_c, door, tilt, lat, lon, sig_ok, chain_ok FROM readings WHERE container=? AND seq>=? ORDER BY seq").all(container, minSeq) as Row[];
  const all = db.prepare("SELECT ts, value FROM trusted WHERE container=? ORDER BY seq").all(container) as { ts: string; value: number | null }[];
  const risk = scoreRisk(all);
  const totals = db.prepare("SELECT COUNT(*) n, SUM(sig_ok) sig, SUM(chain_ok) chain FROM readings WHERE container=?").get(container) as Row;
  const att = db.prepare("SELECT COUNT(*) n, SUM(ok) ok FROM attestations WHERE container=?").get(container) as Row;
  const perNode = db.prepare(`SELECT r.node, r.seq, r.ts, r.t_air, r.t_probe, r.case_c, r.sig_ok, r.chain_ok,
      (SELECT COUNT(*) FROM attestations a WHERE a.container=r.container AND a.node=r.node AND a.seq=r.seq AND a.ok=1) AS attested
    FROM readings r WHERE r.container=? AND r.seq=(SELECT MAX(seq) FROM readings WHERE container=r.container AND node=r.node)`).all(container) as Row[];
  const events = db.prepare("SELECT id, ts, kind, node, detail FROM events WHERE container=? ORDER BY id DESC LIMIT 30").all(container) as Row[];
  const last = readings.at(-1);
  return {
    container,
    limitC: FROZEN_SEAFOOD.limitC,
    nodes,
    perNode,
    trusted,
    readings,
    risk,
    position: last ? { lat: last.lat, lon: last.lon, ts: last.ts } : null,
    totals: { readings: Number(totals.n ?? 0), sigOk: Number(totals.sig ?? 0), chainOk: Number(totals.chain ?? 0), attestations: Number(att.n ?? 0), attestOk: Number(att.ok ?? 0) },
    events,
  };
}

export type Snapshot = ReturnType<typeof containerSnapshot>;
