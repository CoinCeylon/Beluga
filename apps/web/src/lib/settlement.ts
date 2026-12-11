import { FROZEN_SEAFOOD } from '@beluga/core';
import 'server-only';
import { db } from './db';
import { PARTIES } from './roles';

// How a cold-chain sale really settles, beyond "release the money":
//  1. Price on arrival quality. The agreed bands lower the seller's share as the cargo spends longer too warm
//     (a landed-quality clause). The Cardano escrow enforces this split; nobody can change it after locking.
//  2. Who carried the risk. Under the agreed Incoterm the risk passes from seller to buyer at a fixed point
//     (on board the vessel for FOB, CFR and CIF; at the buyer's door for DAP). Each too-warm spell is placed in
//     a custody segment, so the statement says who bears that loss and where it can be recovered from.
//  3. Inspection window. After delivery the buyer has an agreed time to inspect and raise a quality claim
//     (with a surveyor's report). With no claim, the payment is released automatically, as the buyer agreed.
//  4. Claim. A claim holds the release, is recorded on Cardano, and goes to the seller and the insurer with the
//     evidence file. If they cannot agree, the contract's arbitration clause applies; the money stays in escrow
//     until the buyer releases it or the contract deadline passes, when the seller can collect per the sensors.

export const INCOTERMS = {
  FOB: {
    name: 'FOB, free on board',
    passes: 'loaded',
    insurance: "the buyer's own cargo policy",
  },
  CFR: {
    name: 'CFR, cost and freight',
    passes: 'loaded',
    insurance: "the buyer's own cargo policy",
  },
  CIF: {
    name: 'CIF, cost, insurance and freight',
    passes: 'loaded',
    insurance: 'the cargo policy the seller bought for the buyer (CIF)',
  },
  DAP: {
    name: 'DAP, delivered at place',
    passes: 'delivered',
    insurance: "the seller's own cargo policy",
  },
} as const;
export type Incoterm = keyof typeof INCOTERMS;

/** Inspection windows offered in the terms, in minutes. The 10-minute one exists for rehearsals. */
export const CLAIM_WINDOWS = [10, 60, 1440, 2880, 4320] as const;

export type Segment = {
  id: 'packhouse' | 'port' | 'sea' | 'after';
  label: string;
  custodian: string;
  degreeMinutes: number;
  minutes: number;
  risk: 'seller' | 'buyer';
  recover: string;
};

export type Claim = { at: string; reason: string; hash: string; anchor_tx: string | null };

type Row = Record<string, unknown>;

/** The voyage time each handover was first confirmed (from its frozen report). */
function stageTimes(container: string) {
  const rows = db
    .prepare('SELECT stage, report, from_at, to_at, disputed_at FROM handovers WHERE container=?')
    .all(container) as Row[];
  const voyage = (id: string) => {
    const h = rows.find((r) => r.stage === id);
    return h?.report ? (JSON.parse(String(h.report)).voyage_time as string | null) : null;
  };
  const d = rows.find((r) => r.stage === 'delivered');
  const closedAt =
    d && ((d.from_at && d.to_at) || d.disputed_at)
      ? [d.from_at, d.to_at, d.disputed_at].filter(Boolean).map(String).sort().at(-1)!
      : null;
  return {
    sealed: voyage('sealed'),
    loaded: voyage('loaded'),
    delivered: voyage('delivered'),
    deliveredAt: closedAt,
  };
}

/** Too-warm degree-minutes in each custody segment, and who carries that risk under the Incoterm. */
export function riskSegments(container: string, incoterm: Incoterm, limitC: number): Segment[] {
  const t = stageTimes(container);
  const pts = db
    .prepare('SELECT ts, value FROM trusted WHERE container=? ORDER BY seq')
    .all(container) as { ts: string; value: number | null }[];
  const passesAtSea = INCOTERMS[incoterm].passes === 'loaded';
  const ins = INCOTERMS[incoterm].insurance;
  const seg: Segment[] = [
    {
      id: 'packhouse',
      label: 'At the packhouse, before sealing',
      custodian: PARTIES.seller.org,
      degreeMinutes: 0,
      minutes: 0,
      risk: 'seller',
      recover: 'The seller carries this: the cargo was still in its own hands.',
    },
    {
      id: 'port',
      label: 'Sealed, waiting at Colombo port',
      custodian: PARTIES.forwarder.org,
      degreeMinutes: 0,
      minutes: 0,
      risk: 'seller',
      recover: `Risk is still the seller's until loading. The seller can recover from the forwarder if its reefer plug-in or handling failed.`,
    },
    {
      id: 'sea',
      label: 'At sea, Colombo to Rotterdam',
      custodian: `${PARTIES.forwarder.org} (carrier)`,
      degreeMinutes: 0,
      minutes: 0,
      risk: passesAtSea ? 'buyer' : 'seller',
      recover: `${passesAtSea ? "The buyer's risk from loading" : "Still the seller's risk under DAP"}. Recover from ${ins}, or from the carrier if the reefer unit failed (the claim file shows when and where).`,
    },
    {
      id: 'after',
      label: 'After delivery to the buyer',
      custodian: PARTIES.buyer.org,
      degreeMinutes: 0,
      minutes: 0,
      risk: 'buyer',
      recover: 'The buyer carries this: the cargo was already in its own hands.',
    },
  ];
  const which = (ts: string) =>
    t.sealed && ts < t.sealed
      ? seg[0]
      : !t.sealed || !t.loaded || ts < t.loaded
        ? t.sealed
          ? seg[1]
          : seg[0]
        : !t.delivered || ts < t.delivered
          ? seg[2]
          : seg[3];
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    if (p.value === null || p.value <= limitC) continue;
    const minutes = (Date.parse(pts[i + 1].ts) - Date.parse(p.ts)) / 60000;
    const s = which(p.ts);
    s.minutes += minutes;
    s.degreeMinutes += (p.value - limitC) * minutes;
  }
  for (const s of seg) {
    s.degreeMinutes = Math.round(s.degreeMinutes);
    s.minutes = Math.round(s.minutes);
  }
  return seg;
}

const bandIndex = (bands: { maxDegreeMinutes: number }[], dm: number) => {
  const i = bands.findIndex((b) => dm <= b.maxDegreeMinutes);
  return i < 0 ? bands.length : i;
};
const pctFor = (bands: { maxDegreeMinutes: number; sellerPct: number }[], dm: number) =>
  bands[bandIndex(bands, dm)]?.sellerPct ?? 0;

/**
 * The settlement statement every party sees: the money, the evidence it rests on, who carried each risk, the
 * inspection window and any claim. Before the sensors sign the summary it is a forecast from the live record.
 */
export function settlementStatement(container: string) {
  const a = db.prepare('SELECT * FROM agreements WHERE container=?').get(container) as
    Row | undefined;
  if (!a) return null;
  const terms = JSON.parse(String(a.terms)) as {
    bands: { maxDegreeMinutes: number; sellerPct: number }[];
    limitC?: number;
    incoterm?: Incoterm;
    claimWindowMin?: number;
    deadline: number;
    ownWallet?: Record<string, boolean>;
  };
  const incoterm: Incoterm = terms.incoterm ?? 'CIF';
  const limitC = terms.limitC ?? FROZEN_SEAFOOD.limitC;
  const windowMin = terms.claimWindowMin ?? 2880;
  const s = db.prepare('SELECT summary, sigs FROM summaries WHERE container=?').get(container) as
    Row | undefined;
  const summary = s ? (JSON.parse(String(s.summary)) as { degreeMinutes: number }) : null;
  const sigs = s ? (JSON.parse(String(s.sigs)) as { node: string }[]) : [];
  const signed = sigs.length >= 2;
  const segments = riskSegments(container, incoterm, limitC);
  const liveDm = segments.reduce((n, x) => n + x.degreeMinutes, 0);
  const dm = summary?.degreeMinutes ?? liveDm;
  const band = bandIndex(terms.bands, dm);
  const pct = pctFor(terms.bands, dm);
  const locked = Number(a.amount_lovelace) / 1e6;
  const seller = Math.round(locked * pct * 10000) / 1e6;
  const buyer = Math.round((locked - seller) * 1e6) / 1e6;
  const { deliveredAt } = stageTimes(container);
  const endsAt = deliveredAt
    ? new Date(Date.parse(deliveredAt) + windowMin * 60000).toISOString()
    : null;
  const claim = a.claim_json ? (JSON.parse(String(a.claim_json)) as Claim) : null;
  const settled = !!a.settle_tx;
  const status = settled
    ? 'released'
    : claim
      ? 'claimed'
      : !summary || !signed
        ? deliveredAt
          ? 'waiting-sensors'
          : 'in-transit'
        : endsAt && Date.now() > Date.parse(endsAt)
          ? 'window-ended'
          : 'inspection';
  const deduction = Math.round((locked - seller) * 1e6) / 1e6;
  const atFault = segments.filter((x) => x.degreeMinutes > 0);
  return {
    status,
    final: !!summary && signed,
    /** Who signed the summary: the sensors, or (witness levels 0 to 2) Beluga's bridge and the confirming companies. */
    signedBy: sigs.map((x) => x.node),
    incoterm,
    incotermName: INCOTERMS[incoterm].name,
    riskPasses:
      INCOTERMS[incoterm].passes === 'loaded'
        ? 'when the cargo is loaded on the vessel in Colombo'
        : 'when the cargo is delivered to the buyer in Rotterdam',
    lockedAda: locked,
    degreeMinutes: dm,
    band,
    bandText:
      band >= terms.bands.length
        ? `more than ${terms.bands.at(-1)!.maxDegreeMinutes} degree-minutes: the seller gets 0%`
        : `up to ${terms.bands[band].maxDegreeMinutes} degree-minutes: the seller gets ${pct}%`,
    sellerPct: pct,
    lines: [
      { label: 'Price locked in escrow by the buyer', ada: locked },
      ...(deduction > 0
        ? [{ label: `Price adjustment for warm cargo (${100 - pct}%)`, ada: -deduction }]
        : []),
      { label: 'Paid to the seller', ada: seller, total: true },
      ...(deduction > 0 ? [{ label: 'Returned to the buyer', ada: buyer }] : []),
    ],
    segments,
    liability: atFault.length
      ? atFault
          .map(
            (x) =>
              `${x.degreeMinutes} degree-minutes ${x.label.toLowerCase()} (${x.custodian} had the cargo): ${x.risk}'s risk. ${x.recover}`
          )
          .join(' ')
      : 'The cargo never went over the limit, so nobody carries a loss.',
    window: {
      minutes: windowMin,
      deliveredAt,
      endsAt,
      autoRelease: !terms.ownWallet?.buyer,
    },
    claim,
    deadline: new Date(terms.deadline).toISOString(),
  };
}
export type Statement = NonNullable<ReturnType<typeof settlementStatement>>;
