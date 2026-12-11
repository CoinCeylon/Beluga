import type { Role as ChainRole } from '@beluga/chain';
import {
  VOYAGE_DAYS,
  WITNESS_LEVELS,
  blake2b256Hex,
  canonicalBytes,
  summaryMessage,
  verifyHex,
  voyageSummary,
  witnessSummary,
  type NodeId,
  type VoyageSummary,
  type WitnessLevel,
} from '@beluga/core';
import 'server-only';
import { chain, chainEnabled, mnemonic, walletInfo } from './chainctx';
import { db } from './db';
import { log } from './log';
import { manualReadings } from './manual';
import { proofStatus } from './midnight';
import { containerSnapshot } from './queries';
import { STAGES, type Role, type StageId } from './roles';
import { settlementStatement, type Claim } from './settlement';
import type { TermsInput } from './terms';
import { holdForSignature, partyWallet, takePending } from './wallets';
import { signAsWitness, witnessKeys, witnessRows } from './witness';

type Row = Record<string, unknown>;
const now = () => new Date().toISOString();
const DAY = 86400000;

export const DEFAULT_BANDS = [
  { maxDegreeMinutes: 30, sellerPct: 100 },
  { maxDegreeMinutes: 180, sellerPct: 95 },
  { maxDegreeMinutes: 600, sellerPct: 70 },
];

function event(container: string, kind: string, detail: string, node: string | null = null) {
  log.info(kind, { container, node: node ?? undefined, detail });
  db.prepare(
    'INSERT INTO events (container, ts, kind, node, detail, created_at) VALUES (?,?,?,?,?,?)'
  ).run(container, now(), kind, node, detail, now());
}

/** A handover is closed when both sides confirmed, or when it was disputed (custody still moves on, with the dispute on record). */
const closed = (h: Row | undefined) => !!h && ((!!h.from_at && !!h.to_at) || !!h.disputed_at);

/** Minutes a party has to confirm after the other side did, before the handover is marked disputed (H4). */
const DISPUTE_AFTER_MIN = Number(process.env.DISPUTE_AFTER_MIN ?? 120);

function autoDispute(container: string) {
  const open = db
    .prepare(
      'SELECT * FROM handovers WHERE container=? AND disputed_at IS NULL AND ((from_at IS NULL) <> (to_at IS NULL))'
    )
    .all(container) as Row[];
  for (const h of open) {
    const since = Date.parse(String(h.from_at ?? h.to_at));
    if (Date.now() - since < DISPUTE_AFTER_MIN * 60000) continue;
    const missing = h.from_at ? (h.to_role as Role) : (h.from_role as Role);
    markDisputed(container, h, missing, `No confirmation within ${DISPUTE_AFTER_MIN} minutes`);
  }
}

function markDisputed(container: string, h: Row, by: Role, reason: string) {
  const st = STAGES.find((x) => x.id === h.stage)!;
  db.prepare(
    'UPDATE handovers SET disputed_by=?, dispute_reason=?, disputed_at=? WHERE id=? AND disputed_at IS NULL'
  ).run(by, reason, now(), h.id as number);
  event(
    container,
    'handover_disputed',
    `${st.label}: disputed by the ${by}: "${reason}". The sensor record stays as it is, and the payment can still be settled.`
  );
  // The party that did confirm anchors the report, with the dispute noted.
  const confirmer = (h.from_at ? st.from : st.to) as ChainRole;
  const extra = { disputed_by: by, dispute_hash: blake2b256Hex(new TextEncoder().encode(reason)) };
  if (!chainEnabled()) {
    db.prepare("UPDATE handovers SET anchor_tx='offline' WHERE id=?").run(h.id as number);
  } else {
    void anchorHandover(
      container,
      h.id as number,
      st.label,
      confirmer,
      String(h.report_hash),
      st.id,
      extra
    );
  }
}

export function disputeHandover(container: string, stage: StageId, role: Role, reason: string) {
  const st = STAGES.find((s) => s.id === stage);
  if (!st) throw new Error('Unknown stage');
  if (role !== st.from && role !== st.to)
    throw new Error(`The ${role} is not part of this handover`);
  const text = reason.trim().slice(0, 200);
  if (!text) throw new Error('Say why you refuse, so the record shows it');
  const h = db
    .prepare('SELECT * FROM handovers WHERE container=? AND stage=?')
    .get(container, stage) as Row | undefined;
  if (!h || !(role === st.from ? h.to_at : h.from_at))
    throw new Error('The other side has not confirmed yet, so there is nothing to refuse');
  if (role === st.from ? h.from_at : h.to_at)
    throw new Error('You already confirmed this handover');
  if (h.disputed_at) throw new Error('Already disputed');
  markDisputed(container, h, role, text);
}

export async function shipment(container: string) {
  autoDispute(container);
  autoRelease(container);
  const a = db.prepare('SELECT * FROM agreements WHERE container=?').get(container) as
    Row | undefined;
  const hs = db
    .prepare('SELECT * FROM handovers WHERE container=? ORDER BY id')
    .all(container) as Row[];
  const s = db.prepare('SELECT * FROM summaries WHERE container=?').get(container) as
    Row | undefined;
  const wallets = chainEnabled()
    ? Object.fromEntries(
        await Promise.all(
          (['buyer', 'seller', 'forwarder'] as const).map(async (r) => [
            r,
            await partyWallet(r).catch(() => null),
          ])
        )
      )
    : null;
  // Self-heal: a fully confirmed handover that isn't anchored yet (failed, or the server restarted) gets anchored now.
  if (chainEnabled()) {
    for (const h of hs) {
      const st = STAGES.find((x) => x.id === h.stage);
      if (st && h.from_at && h.to_at && !h.anchor_tx)
        void anchorHandover(
          container,
          h.id as number,
          st.label,
          st.to as ChainRole,
          String(h.report_hash),
          st.id
        );
      else if (st && h.disputed_at && !h.anchor_tx) {
        const confirmer = (h.from_at ? st.from : st.to) as ChainRole;
        void anchorHandover(
          container,
          h.id as number,
          st.label,
          confirmer,
          String(h.report_hash),
          st.id,
          {
            disputed_by: String(h.disputed_by),
            dispute_hash: blake2b256Hex(new TextEncoder().encode(String(h.dispute_reason))),
          }
        );
      }
    }
  }
  return {
    container,
    chainEnabled: chainEnabled(),
    wallets,
    agreement: a
      ? {
          ...a,
          terms: JSON.parse(a.terms as string),
          settle: a.settle_json ? JSON.parse(a.settle_json as string) : null,
        }
      : null,
    handovers: STAGES.map((st) => {
      const h = hs.find((x) => x.stage === st.id);
      return {
        ...st,
        report: h?.report ? JSON.parse(h.report as string) : null,
        report_hash: h?.report_hash ?? null,
        from_at: h?.from_at ?? null,
        to_at: h?.to_at ?? null,
        anchor_tx: h?.anchor_tx ?? null,
        disputed_by: h?.disputed_by ?? null,
        dispute_reason: h?.dispute_reason ?? null,
        disputed_at: h?.disputed_at ?? null,
      };
    }),
    summary: s ? { ...JSON.parse(s.summary as string), sigs: JSON.parse(s.sigs as string) } : null,
    witness: (() => {
      const level = witnessLevelOf(container);
      return {
        level,
        ...WITNESS_LEVELS[level],
        rows: level < 3 ? witnessRows(container, level).length : null,
      };
    })(),
    manual: manualReadings(container),
    statement: settlementStatement(container),
    midnight: proofStatus(container, a ? Number(JSON.parse(a.terms as string).limitC ?? -18) : -18),
  };
}

export async function createAgreement(container: string, input: TermsInput) {
  if (db.prepare('SELECT 1 FROM agreements WHERE container=?').get(container))
    throw new Error('Agreement already exists');
  const level = input.witnessLevel;
  const nodes = db
    .prepare('SELECT node, pubkey FROM nodes WHERE container=? ORDER BY node')
    .all(container) as Row[];
  if (level === 3 && nodes.length !== 3)
    throw new Error("Start the container's nodes first, so their keys go into the terms");
  const [buyer, seller, forwarder] = await Promise.all([
    partyWallet('buyer'),
    partyWallet('seller'),
    partyWallet('forwarder'),
  ]);
  const t0 = Date.now();
  const terms = {
    container,
    product: `${input.product}, ${input.quantityT} t`,
    route: 'Colombo (LKCMB) → Rotterdam (NLRTM)',
    limitC: -18,
    buyer: buyer?.pkh ?? '',
    seller: seller?.pkh ?? '',
    forwarder: forwarder?.pkh ?? '',
    // Fixed when the terms are made, so changing a wallet later can't redirect the payment.
    payTo: { buyer: buyer?.address ?? '', seller: seller?.address ?? '' },
    ownWallet: { buyer: !!buyer?.own, seller: !!seller?.own, forwarder: !!forwarder?.own },
    // The record that decides the payout (the witness ladder) and the three keys the escrow will accept, any two
    // of which must sign the voyage summary: the sensors at level 3; the bridge, forwarder and buyer below it.
    witnessLevel: level,
    nodeKeys: level === 3 ? nodes.map((n) => n.pubkey as string) : witnessKeys(),
    bands: input.bands,
    incoterm: input.incoterm,
    claimWindowMin: input.claimWindowMin,
    deadline: t0 + input.deadlineDays * DAY,
    reclaimAfter: t0 + (input.deadlineDays + 15) * DAY,
  };
  db.prepare(
    'INSERT INTO agreements (container, terms, amount_lovelace, seller_at, created_at) VALUES (?,?,?,?,?)'
  ).run(container, JSON.stringify(terms), Math.round(input.amountAda * 1e6), now(), now());
  event(
    container,
    'agreement',
    `Seller proposed the shipment terms and confirmed with fingerprint. The payout follows: ${WITNESS_LEVELS[level].name} (level ${level}).`
  );
}

/** Which record decides the payout for this container (level 3, the sensors, when there are no terms yet). */
export function witnessLevelOf(container: string): WitnessLevel {
  const a = db.prepare('SELECT terms FROM agreements WHERE container=?').get(container) as
    { terms: string } | undefined;
  const l = a ? JSON.parse(a.terms).witnessLevel : undefined;
  return l === 0 || l === 1 || l === 2 ? l : 3;
}

export function signAgreement(container: string, role: 'forwarder' | 'buyer') {
  const col = role === 'forwarder' ? 'forwarder_at' : 'buyer_at';
  const r = db
    .prepare(`UPDATE agreements SET ${col}=? WHERE container=? AND ${col} IS NULL`)
    .run(now(), container);
  if (!r.changes) throw new Error('Nothing to sign');
  event(
    container,
    'agreement',
    `${role === 'buyer' ? 'Buyer' : 'Forwarder'} signed the terms with fingerprint.`
  );
}

function agreementRow(container: string) {
  const a = db.prepare('SELECT * FROM agreements WHERE container=?').get(container) as
    Row | undefined;
  if (!a) throw new Error('No agreement yet');
  return a;
}

/** Returns the lock transaction, or `{ sign }` when the buyer must sign it in their own wallet first. */
export async function lockFunds(
  container: string,
  accountId: string
): Promise<string | { sign: string }> {
  const a = agreementRow(container);
  if (!a.forwarder_at || !a.buyer_at) throw new Error('All three parties must sign first');
  if (a.lock_tx) throw new Error('Already locked');
  const terms = JSON.parse(a.terms as string);
  if (!chainEnabled()) return finishLock(container, a, 'offline', false);
  const c = await chain();
  if (terms.ownWallet?.buyer) {
    const unsigned = await c.buildLock(terms.payTo.buyer, terms, Number(a.amount_lovelace));
    holdForSignature(container, { kind: 'lock', accountId, unsigned, meta: {} });
    return { sign: unsigned };
  }
  const res = await c.lock(mnemonic('buyer')!, terms, Number(a.amount_lovelace));
  return finishLock(container, a, res.txHash, false);
}

function finishLock(container: string, a: Row, tx: string, own: boolean) {
  db.prepare('UPDATE agreements SET lock_tx=? WHERE container=? AND lock_tx IS NULL').run(
    tx,
    container
  );
  event(
    container,
    'escrow_locked',
    `Buyer locked ${Number(a.amount_lovelace) / 1e6} test ADA until delivery${own ? ', from their own wallet' : ''}${tx === 'offline' ? ' (test mode)' : ''}.`
  );
  return tx;
}

/** The buyer's wallet signed what we built: add its signature, submit, and record the result. */
export async function submitSigned(container: string, accountId: string, witnessSet: string) {
  const p = takePending(container, accountId);
  const c = await chain();
  const txHash = await c.submitWitnessed(p.unsigned, witnessSet);
  const a = agreementRow(container);
  if (p.kind === 'lock') return finishLock(container, a, txHash, true);
  finishSettle(container, a, txHash, p.meta.pct, true);
  return txHash;
}

/** Container seal numbers look like "MLCN4471203" or "ML-CN 4471203": letters, digits, spaces and dashes. */
const SEAL = /^[A-Z0-9][A-Z0-9 -]{3,19}$/;

export async function confirmHandover(
  container: string,
  stage: StageId,
  role: Role,
  sealNo?: string
) {
  const st = STAGES.find((s) => s.id === stage);
  if (!st) throw new Error('Unknown stage');
  if (role !== st.from && role !== st.to)
    throw new Error(`The ${role} is not part of this handover`);
  // Custody must follow the real order, or the insurer's "who had the cargo" view would be wrong.
  const idx = STAGES.findIndex((s) => s.id === stage);
  if (idx > 0) {
    const prev = db
      .prepare('SELECT from_at, to_at, disputed_at FROM handovers WHERE container=? AND stage=?')
      .get(container, STAGES[idx - 1].id) as Row | undefined;
    if (!closed(prev)) throw new Error(`Finish "${STAGES[idx - 1].label}" first`);
  }
  if (stage === 'delivered') {
    const span = db
      .prepare('SELECT MIN(ts) a, MAX(ts) b FROM readings WHERE container=?')
      .get(container) as { a: string | null; b: string | null };
    const days = span.a && span.b ? (Date.parse(span.b) - Date.parse(span.a)) / DAY : 0;
    if (days < VOYAGE_DAYS - 0.5)
      throw new Error(`The container is still at sea (day ${Math.floor(days)} of ${VOYAGE_DAYS})`);
  }
  const existing = db
    .prepare('SELECT disputed_at FROM handovers WHERE container=? AND stage=?')
    .get(container, stage) as Row | undefined;
  if (existing?.disputed_at) throw new Error('This handover is disputed; the record is closed');
  db.prepare(
    'INSERT OR IGNORE INTO handovers (container, stage, from_role, to_role, created_at) VALUES (?,?,?,?,?)'
  ).run(container, stage, st.from, st.to, now());
  let h = db
    .prepare('SELECT * FROM handovers WHERE container=? AND stage=?')
    .get(container, stage) as Row & { id: number };
  let seal: string | null = null;
  if (stage === 'sealed' && !h.report) {
    // The seller seals the container and records the seal number first; the forwarder checks it before signing.
    if (role !== 'seller')
      throw new Error('The seller confirms packing first, with the container seal number');
    seal = (sealNo ?? '').trim().toUpperCase();
    if (!SEAL.test(seal))
      throw new Error('Enter the container seal number (4 to 20 letters or digits)');
  }
  if (!h.report) {
    // Freeze the evidence at the moment of the first confirmation.
    const snap = containerSnapshot(container, 5);
    const rows = db
      .prepare('SELECT seq, node, hash FROM readings WHERE container=? AND sig_ok=1')
      .all(container) as { seq: number; node: string; hash: string }[];
    const last = snap.trusted.at(-1);
    const report = {
      container,
      stage,
      label: st.label,
      at: now(),
      voyage_time: last?.ts ?? null,
      trusted_temp_c: last?.value ?? null,
      quality_band: snap.risk.band,
      degree_minutes: snap.risk.degreeMinutes,
      readings: rows.length,
      readings_root: rows.length ? (await import('@beluga/core')).readingsRoot(rows) : null,
      position: snap.position,
      ...(seal ? { seal_no: seal } : {}),
    };
    const hash = blake2b256Hex(canonicalBytes(report));
    db.prepare('UPDATE handovers SET report=?, report_hash=? WHERE id=?').run(
      JSON.stringify(report),
      hash,
      h.id
    );
  }
  const col = role === st.from ? 'from_at' : 'to_at';
  db.prepare(`UPDATE handovers SET ${col}=COALESCE(${col}, ?) WHERE id=?`).run(now(), h.id);
  if (st.from === st.to)
    db.prepare('UPDATE handovers SET to_at=COALESCE(to_at, from_at) WHERE id=?').run(h.id);
  h = db.prepare('SELECT * FROM handovers WHERE id=?').get(h.id) as Row & { id: number };
  event(container, 'handover', `${st.label}: ${role} confirmed with fingerprint.`);

  if (h.from_at && h.to_at && !h.anchor_tx) {
    if (!chainEnabled()) {
      db.prepare("UPDATE handovers SET anchor_tx='offline' WHERE id=?").run(h.id);
      event(container, 'handover_anchored', `${st.label}: handover report recorded (test mode).`);
    } else {
      // Anchoring waits for the wallet's previous transaction to confirm, which can take a minute,
      // so it runs in the background; the page polls and shows the transaction when it lands.
      void anchorHandover(
        container,
        h.id,
        st.label,
        st.to as ChainRole,
        String(h.report_hash),
        stage
      );
    }
  }
}

const anchoring = new Set<number>();
async function anchorHandover(
  container: string,
  id: number,
  label: string,
  payer: ChainRole,
  reportHash: string,
  stage: StageId,
  extra: Record<string, string> = {}
) {
  if (anchoring.has(id)) return;
  anchoring.add(id);
  try {
    const c = await chain();
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        // The receiving party anchors the report and pays the fee.
        const { txHash } = await c.anchor(mnemonic(payer)!, {
          action: 'handover',
          container,
          stage,
          report_hash: reportHash,
          ...extra,
        });
        db.prepare('UPDATE handovers SET anchor_tx=? WHERE id=?').run(txHash, id);
        event(
          container,
          'handover_anchored',
          `${label}: handover report recorded on Cardano for good${extra.disputed_by ? `, marked as disputed by the ${extra.disputed_by}` : ''}.`
        );
        return;
      } catch (e) {
        log.warn('handover anchor failed, retrying', { container, stage, attempt, error: e });
        await new Promise((r) => setTimeout(r, 15000));
      }
    }
    event(
      container,
      'handover_anchor_failed',
      `${label}: could not record on Cardano yet. It tries again when the page reloads.`
    );
  } finally {
    anchoring.delete(id);
  }
}

/** Server's view of the summary; nodes recompute it themselves before signing. */
export function computeSummary(container: string, upToSeq: number): VoyageSummary {
  const rows = db
    .prepare(
      'SELECT node, seq, ts, t_air AS t_air_c, hash FROM readings WHERE container=? AND sig_ok=1 AND seq<=? ORDER BY seq, node'
    )
    .all(container, upToSeq) as unknown as {
    node: NodeId;
    seq: number;
    ts: string;
    t_air_c: number;
    hash: string;
  }[];
  return voyageSummary(container, rows);
}

export function requestSummary(container: string) {
  const level = witnessLevelOf(container);
  if (level < 3) return requestWitnessSummary(container, level);
  // Cover only complete time steps (all three nodes reported, or the step is older than the latest).
  const top = db.prepare('SELECT MAX(seq) AS m FROM readings WHERE container=?').get(container) as {
    m: number | null;
  };
  const upToSeq = Math.max(0, (top.m ?? 0) - 1);
  const s = computeSummary(container, upToSeq);
  db.prepare(
    "INSERT INTO summaries (container, summary, sigs, created_at) VALUES (?,?,?,?) ON CONFLICT(container) DO UPDATE SET summary=excluded.summary, sigs='[]', created_at=excluded.created_at"
  ).run(container, JSON.stringify({ ...s, upToSeq }), '[]', now());
  event(
    container,
    'summary_requested',
    `Voyage closed. Asked the sensors to confirm the voyage summary (${s.degreeMinutes} degree-minutes too warm, ${s.count} readings).`
  );
  return s;
}

/**
 * Levels 0 to 2: the summary is computed from the agreed record (reefer feed, logger file or countersigned manual
 * readings). The bridge signs what it computed; the forwarder and the buyer each confirm it with a fingerprint.
 */
function requestWitnessSummary(container: string, level: WitnessLevel) {
  const rows = witnessRows(container, level);
  if (rows.length < 2)
    throw new Error(
      level === 0
        ? 'Add at least two countersigned manual readings first'
        : level === 1
          ? 'Upload the data logger file first'
          : 'No reefer telematics received yet for this container'
    );
  const s = witnessSummary(container, rows);
  const sig = signAsWitness('bridge', s);
  db.prepare(
    'INSERT INTO summaries (container, summary, sigs, created_at) VALUES (?,?,?,?) ON CONFLICT(container) DO UPDATE SET summary=excluded.summary, sigs=excluded.sigs, created_at=excluded.created_at'
  ).run(
    container,
    JSON.stringify({ ...s, upToSeq: -1, upToTs: rows.at(-1)!.ts }),
    JSON.stringify([sig]),
    now()
  );
  event(
    container,
    'summary_requested',
    `Voyage closed. The ${WITNESS_LEVELS[level].name.toLowerCase()} record gives ${s.degreeMinutes} degree-minutes too warm over ${s.count} readings. Beluga's bridge signed it; the forwarder or the buyer confirms it next.`
  );
  return s;
}

/** Levels 0 to 2: the forwarder or the buyer confirms the summary (fingerprint), which adds their signature. */
export function confirmWitnessSummary(container: string, role: 'forwarder' | 'buyer') {
  if (witnessLevelOf(container) === 3)
    throw new Error('At level 3 the sensors sign the summary, not the companies');
  const p = pendingSummary(container);
  if (!p) throw new Error('Close the voyage first');
  if (p.sigs.some((x) => x.node === role)) throw new Error('You already confirmed it');
  p.sigs.push(signAsWitness(role, p.summary) as (typeof p.sigs)[number]);
  db.prepare('UPDATE summaries SET sigs=? WHERE container=?').run(
    JSON.stringify(p.sigs),
    container
  );
  event(
    container,
    'summary_signed',
    `The ${role} checked the voyage summary (${p.summary.degreeMinutes} degree-minutes too warm) and confirmed it with fingerprint.`
  );
}

export function pendingSummary(container: string) {
  const s = db.prepare('SELECT summary, sigs FROM summaries WHERE container=?').get(container) as
    Row | undefined;
  if (!s) return null;
  const { upToSeq, upToTs, ...summary } = JSON.parse(s.summary as string) as VoyageSummary & {
    upToSeq: number;
    upToTs?: string;
  };
  return s
    ? {
        summary,
        upToSeq,
        upToTs: upToTs ?? null,
        sigs: JSON.parse(s.sigs as string) as {
          node: string;
          keyIndex: number;
          signature: string;
        }[],
      }
    : null;
}

export function addSummarySig(container: string, node: string, signature: string) {
  const p = pendingSummary(container);
  if (!p) throw new Error('No summary pending');
  // Below level 3 the sensors are only a second witness: their signatures are not what the escrow checks.
  if (witnessLevelOf(container) < 3) return;
  const nodes = db
    .prepare('SELECT node, pubkey FROM nodes WHERE container=? ORDER BY node')
    .all(container) as Row[];
  const keyIndex = nodes.findIndex((n) => n.node === node);
  if (keyIndex < 0) throw new Error('Unknown node');
  if (!verifyHex(signature, summaryMessage(p.summary), nodes[keyIndex].pubkey as string))
    throw new Error('Bad summary signature');
  if (p.sigs.some((x) => x.node === node)) return;
  p.sigs.push({ node, keyIndex, signature });
  db.prepare('UPDATE summaries SET sigs=? WHERE container=?').run(
    JSON.stringify(p.sigs),
    container
  );
  event(
    container,
    'summary_signed',
    `Sensor ${node} checked the summary against its own record and confirmed it.`,
    node
  );
}

/** Returns the settlement transaction, or `{ sign }` when the buyer must sign it in their own wallet first. */
export async function settleEscrow(
  container: string,
  accountId: string,
  by: 'buyer' | 'seller' | 'auto' = 'buyer'
): Promise<string | { sign: string }> {
  const a = agreementRow(container);
  if (!a.lock_tx) throw new Error('Funds are not locked');
  if (a.settle_tx) throw new Error('Already settled');
  const p = pendingSummary(container);
  if (!p || new Set(p.sigs.map((s) => s.keyIndex)).size < 2)
    throw new Error(
      witnessLevelOf(container) < 3
        ? 'The forwarder or the buyer must confirm the voyage summary first'
        : 'Need at least 2 node signatures on the summary'
    );
  const terms = JSON.parse(a.terms as string);
  // The seller can only collect once the contract deadline has passed (the escrow script checks this too).
  if (by === 'seller' && Date.now() <= Number(terms.deadline))
    throw new Error(
      `The seller can collect after the contract deadline, ${new Date(terms.deadline).toDateString()}`
    );
  settledBy.set(container, by);
  const { sellerPct } = await chain();
  const pct = sellerPct(terms.bands, p.summary.degreeMinutes);
  if (!chainEnabled() || a.lock_tx === 'offline')
    return finishSettle(container, a, 'offline', pct, false);
  const c = await chain();
  const [buyerDemo, sellerDemo] = await Promise.all([walletInfo('buyer'), walletInfo('seller')]);
  const signer: 'buyer' | 'seller' = by === 'seller' ? 'seller' : 'buyer';
  const common = {
    signerRole: signer,
    terms,
    escrow: { txHash: a.lock_tx as string, outputIndex: 0 },
    summary: p.summary,
    sigs: p.sigs.map((s) => ({ keyIndex: s.keyIndex, signature: s.signature })),
    buyerAddress: terms.payTo?.buyer || buyerDemo!.address,
    sellerAddress: terms.payTo?.seller || sellerDemo!.address,
  };
  if (terms.ownWallet?.[signer]) {
    if (by === 'auto') throw new Error("The buyer's own wallet must sign the release");
    const { unsigned } = await c.buildSettle({ ...common, signerAddress: terms.payTo[signer] });
    holdForSignature(container, { kind: 'settle', accountId, unsigned, meta: { pct } });
    return { sign: unsigned };
  }
  const res = await c.settle({ ...common, signerWords: mnemonic(signer)! });
  return finishSettle(container, a, res.txHash, pct, false);
}

function finishSettle(container: string, a: Row, tx: string, pct: number, own: boolean) {
  const p = pendingSummary(container)!;
  const amount = Number(a.amount_lovelace);
  const settle = {
    pct,
    seller_ada: (amount * pct) / 100 / 1e6,
    buyer_ada: (amount * (100 - pct)) / 100 / 1e6,
    nodes: p.sigs.map((s) => s.node).join(''),
    signers: p.sigs.map((s) => s.node),
    witnessLevel: witnessLevelOf(container),
  };
  db.prepare('UPDATE agreements SET settle_tx=?, settle_json=? WHERE container=?').run(
    tx,
    JSON.stringify(settle),
    container
  );
  const disputes = db
    .prepare(
      'SELECT stage, disputed_by FROM handovers WHERE container=? AND disputed_at IS NOT NULL'
    )
    .all(container) as Row[];
  const note = disputes.length
    ? ` Settled on the agreed record; disputed: ${disputes.map((d) => `${STAGES.find((x) => x.id === d.stage)?.label} (by the ${d.disputed_by})`).join(', ')}.`
    : '';
  const by = settledBy.get(container) ?? 'buyer';
  settledBy.delete(container);
  const why =
    by === 'auto'
      ? ' automatically: the inspection window ended with no claim, as the buyer agreed in the terms'
      : by === 'seller'
        ? ' by the seller after the contract deadline'
        : own
          ? " by the buyer's own wallet"
          : ' by the buyer, who accepted the cargo';
  event(
    container,
    'escrow_settled',
    `Payment released${why}: ${pct}% (${settle.seller_ada} test ADA) to the seller, ${settle.buyer_ada} test ADA back to the buyer.${note}`
  );
  return tx;
}

const settledBy = new Map<string, 'buyer' | 'seller' | 'auto'>();

/**
 * The buyer raises a quality claim during the inspection window, for example after a surveyor found damage the
 * sensors can't see. It holds the automatic release, is recorded on Cardano, and goes to the seller and insurer.
 */
export async function lodgeClaim(container: string, reason: string) {
  const st = settlementStatement(container);
  if (!st) throw new Error('No agreement yet');
  if (!st.window.deliveredAt) throw new Error('A claim can be raised once the cargo is delivered');
  if (st.status === 'released') throw new Error('The payment is already released');
  if (st.claim) throw new Error('A claim is already open');
  if (st.window.endsAt && Date.now() > Date.parse(st.window.endsAt))
    throw new Error('The inspection window has ended, so a claim can no longer be raised here');
  const text = reason.trim().slice(0, 300);
  if (text.length < 10)
    throw new Error('Describe the problem, and give the surveyor report number');
  const claim: Claim = {
    at: now(),
    reason: text,
    hash: blake2b256Hex(new TextEncoder().encode(text)),
    anchor_tx: chainEnabled() ? null : 'offline',
  };
  db.prepare('UPDATE agreements SET claim_json=? WHERE container=? AND claim_json IS NULL').run(
    JSON.stringify(claim),
    container
  );
  event(
    container,
    'quality_claim',
    `Buyer raised a quality claim: "${text}". The automatic release is on hold; the claim file goes to the seller and the insurer.`
  );
  if (chainEnabled()) void anchorClaim(container, claim);
}

async function anchorClaim(container: string, claim: Claim) {
  try {
    const c = await chain();
    const { txHash } = await c.anchor(mnemonic('buyer')!, {
      action: 'claim',
      container,
      claim_hash: claim.hash,
    });
    db.prepare('UPDATE agreements SET claim_json=? WHERE container=?').run(
      JSON.stringify({ ...claim, anchor_tx: txHash }),
      container
    );
  } catch (e) {
    log.error('claim anchor failed', { container, error: e });
  }
}

const releasing = new Set<string>();
/** Inspection window over, no claim, sensors signed: release as the buyer agreed (demo-wallet buyers only). */
function autoRelease(container: string) {
  const st = settlementStatement(container);
  if (!st || st.status !== 'window-ended' || !st.window.autoRelease || releasing.has(container))
    return;
  const a = db.prepare('SELECT lock_tx FROM agreements WHERE container=?').get(container) as
    Row | undefined;
  if (!a?.lock_tx) return;
  releasing.add(container);
  settleEscrow(container, 'auto', 'auto')
    .catch((e) => log.error('automatic release failed', { container, error: e }))
    .finally(() => releasing.delete(container));
}
