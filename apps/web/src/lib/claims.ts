import { FROZEN_SEAFOOD, scoreRisk, verifyEvidence, type WitnessLevel } from '@beluga/core';
import 'server-only';
import { db } from './db';
import { evidencePack } from './evidence';
import { PARTIES, STAGES } from './roles';
import { riskConfig } from './terms';

type Row = Record<string, unknown>;

export interface Excursion {
  start: string;
  end: string;
  minutes: number;
  peakC: number;
  degreeMinutes: number;
  lat: number | null;
  lon: number | null;
  custodian: string;
}

/**
 * The insurer's view: when the cargo was too warm, where it was, and who had custody at the time.
 * Custody follows the fingerprint-confirmed handovers: seller until "sealed", forwarder/carrier until "delivered", buyer after.
 */
export function claimFile(container: string) {
  const limit = FROZEN_SEAFOOD.limitC;
  const pts = db
    .prepare('SELECT seq, ts, value FROM trusted WHERE container=? ORDER BY seq')
    .all(container) as { seq: number; ts: string; value: number | null }[];
  const pos = new Map(
    (
      db
        .prepare(
          'SELECT seq, AVG(lat) lat, AVG(lon) lon FROM readings WHERE container=? GROUP BY seq'
        )
        .all(container) as Row[]
    ).map((r) => [r.seq as number, r])
  );
  const hs = db
    .prepare(
      'SELECT stage, report, from_at, to_at, anchor_tx, disputed_by, dispute_reason FROM handovers WHERE container=?'
    )
    .all(container) as Row[];
  const at = (stage: string) => {
    const h = hs.find((x) => x.stage === stage);
    return h?.report ? (JSON.parse(h.report as string).voyage_time as string | null) : null;
  };
  const sealedAt = at('sealed'),
    deliveredAt = at('delivered');
  const custodian = (ts: string) =>
    sealedAt && ts < sealedAt
      ? PARTIES.seller.org
      : !deliveredAt || ts < deliveredAt
        ? `${PARTIES.forwarder.org} (carrier at sea)`
        : PARTIES.buyer.org;

  const excursions: Excursion[] = [];
  let cur: Excursion | null = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      next = pts[i + 1];
    const warm = p.value !== null && p.value > limit;
    const minutes = next ? (Date.parse(next.ts) - Date.parse(p.ts)) / 60000 : 0;
    if (warm) {
      if (!cur) {
        const q = pos.get(p.seq);
        cur = {
          start: p.ts,
          end: p.ts,
          minutes: 0,
          peakC: p.value!,
          degreeMinutes: 0,
          lat: (q?.lat as number) ?? null,
          lon: (q?.lon as number) ?? null,
          custodian: custodian(p.ts),
        };
        excursions.push(cur);
      }
      cur.end = next?.ts ?? p.ts;
      cur.minutes += minutes;
      cur.peakC = Math.max(cur.peakC, p.value!);
      cur.degreeMinutes += (p.value! - limit) * minutes;
    } else cur = null;
  }

  const outvoted = db
    .prepare(
      "SELECT ts, detail FROM events WHERE container=? AND kind IN ('sensor_disagreement','chain_break','bad_signature','key_changed','door_open','gap') ORDER BY id"
    )
    .all(container) as Row[];
  const a = db
    .prepare(
      'SELECT amount_lovelace, lock_tx, settle_tx, settle_json, terms FROM agreements WHERE container=?'
    )
    .get(container) as Row | undefined;
  const checks = verifyEvidence(evidencePack(container));
  return {
    container,
    limitC: limit,
    risk: scoreRisk(pts, riskConfig(container)),
    excursions,
    nodeIncidents: outvoted.map((e) => ({ ts: e.ts as string, detail: e.detail as string })),
    custody: STAGES.map((st) => {
      const h = hs.find((x) => x.stage === st.id);
      return {
        label: st.label,
        from: PARTIES[st.from].org,
        to: PARTIES[st.to].org,
        voyageTime: at(st.id),
        confirmed: !!(h?.from_at && h?.to_at),
        anchorTx: (h?.anchor_tx as string) ?? null,
        seal: h?.report
          ? ((JSON.parse(h.report as string).seal_no as string | undefined) ?? null)
          : null,
        dispute: h?.disputed_by
          ? {
              by: PARTIES[h.disputed_by as keyof typeof PARTIES]?.org ?? String(h.disputed_by),
              reason: String(h.dispute_reason),
            }
          : null,
      };
    }),
    escrow: a
      ? {
          amountAda: Number(a.amount_lovelace) / 1e6,
          lockTx: a.lock_tx as string | null,
          settleTx: a.settle_tx as string | null,
          settle: a.settle_json ? JSON.parse(a.settle_json as string) : null,
          witnessLevel: ((l) => (l === 0 || l === 1 || l === 2 ? l : 3))(
            JSON.parse(String(a.terms ?? '{}')).witnessLevel
          ) as WitnessLevel,
        }
      : null,
    evidence: checks,
  };
}
