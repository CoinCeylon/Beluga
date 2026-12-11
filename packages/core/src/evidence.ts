import { canonicalBytes, canonicalize } from './canonical.ts';
import { blake2b256Hex, GENESIS_PREV, verifyHex } from './crypto.ts';
import { summaryMessage, type VoyageSummary } from './plutus.ts';
import {
  readingHash,
  verifyAttestation,
  verifyReading,
  type Attestation,
  type NodeId,
  type Reading,
} from './reading.ts';
import { voyageSummary } from './summary.ts';
import {
  isWitnessLevel,
  WITNESS_LEVELS,
  witnessSourceMatches,
  witnessSummary,
  type WitnessLevel,
} from './witness.ts';

/**
 * An evidence pack: everything a buyer, insurer or court needs to check a voyage without trusting Beluga's server.
 * Every claim in it is either signed by a node key or anchored on Cardano, so `verifyEvidence` can re-check it offline.
 */
export interface EvidencePack {
  format: 'beluga-evidence/1';
  container: string;
  generatedAt: string;
  nodes: Partial<Record<NodeId, string>>; // ed25519 public keys, hex
  readings: Reading[];
  attestations: Attestation[];
  summary: null | {
    /** upToTs: at witness levels 0 to 2, the last row of the agreed record the summary covers. */
    summary: VoyageSummary & { upToSeq: number; upToTs?: string };
    sigs: { node: string; keyIndex: number; signature: string }[];
  };
  handovers: {
    stage: string;
    report: unknown;
    reportHash: string | null;
    anchorTx: string | null;
  }[];
  agreement: null | {
    terms: { nodeKeys?: string[]; witnessLevel?: number } & Record<string, unknown>;
    lockTx: string | null;
    settleTx: string | null;
  };
  /** Second witnesses: the reefer unit's own telematics and imported logger files. Not signed by the nodes, so not verified here. */
  secondWitness?: {
    source: string;
    ts: string;
    supply_c: number | null;
    return_c: number | null;
    setpoint_c: number | null;
    alarms: string[];
  }[];
}

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export function verifyEvidence(p: EvidencePack): { ok: boolean; checks: Check[] } {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  // 1. Node signatures on every reading.
  const badSig = p.readings.filter((r) => !p.nodes[r.node] || !verifyReading(r, p.nodes[r.node]!));
  add(
    'Reading signatures',
    badSig.length === 0,
    `${p.readings.length - badSig.length}/${p.readings.length} readings carry a valid node signature` +
      (badSig.length
        ? `; bad: ${badSig
            .slice(0, 5)
            .map((r) => `${r.node}#${r.seq}`)
            .join(', ')}`
        : '')
  );

  // 2. Hash chain per node: each reading points at the previous one, so nothing was removed or inserted.
  const breaks: string[] = [];
  for (const node of Object.keys(p.nodes) as NodeId[]) {
    const mine = p.readings.filter((r) => r.node === node).sort((a, b) => a.seq - b.seq);
    let prev = GENESIS_PREV;
    for (const r of mine) {
      if (r.prev !== prev) breaks.push(`${node}#${r.seq}`);
      prev = readingHash(r);
    }
  }
  add(
    'Hash chains',
    breaks.length === 0,
    breaks.length
      ? `chain breaks at ${breaks.slice(0, 5).join(', ')}`
      : "every node's readings link back to its first reading"
  );

  // 3. Peer countersignatures.
  const hashes = new Map(p.readings.map((r) => [`${r.node}#${r.seq}`, readingHash(r)]));
  const badAtt = p.attestations.filter(
    (a) =>
      !p.nodes[a.by] ||
      hashes.get(`${a.node}#${a.seq}`) !== a.hash ||
      !verifyAttestation(a, p.nodes[a.by]!)
  );
  add(
    'Peer countersignatures',
    badAtt.length === 0,
    `${p.attestations.length - badAtt.length}/${p.attestations.length} countersignatures valid`
  );

  // Which record decides the payout (the witness ladder). Packs from before the ladder are level 3.
  const lv = p.agreement?.terms.witnessLevel;
  const level: WitnessLevel = isWitnessLevel(lv) ? lv : 3;
  if (level < 3)
    add(
      'Record that decides the payout',
      true,
      `level ${level}, ${WITNESS_LEVELS[level].name}: trusts ${WITNESS_LEVELS[level].trust}. The sensor readings above are a second witness`
    );

  // 4. Node keys match the ones the parties agreed (and locked in the escrow datum).
  if (level === 3 && p.agreement?.terms.nodeKeys) {
    const keys = Object.keys(p.nodes)
      .sort()
      .map((n) => p.nodes[n as NodeId]);
    const same = JSON.stringify(keys) === JSON.stringify(p.agreement.terms.nodeKeys);
    add(
      'Node keys match the agreement',
      same,
      same
        ? 'the signing keys are the ones written into the escrow terms'
        : 'node keys differ from the agreed terms'
    );
  }

  // 5. Voyage summary: recompute it from the signed readings and check the node signatures the escrow relied on.
  if (p.summary) {
    const { upToSeq, upToTs, ...claimed } = p.summary.summary;
    const good = p.readings.filter((r) => r.seq <= upToSeq && !badSig.includes(r));
    const witnessRows = (p.secondWitness ?? [])
      .filter((w) => witnessSourceMatches(level, w.source) && (!upToTs || w.ts <= upToTs))
      .map((w) => ({ source: w.source, ts: w.ts, temp_c: (w.return_c ?? w.supply_c)! }))
      .filter((w) => Number.isFinite(w.temp_c));
    const mine =
      level < 3
        ? witnessSummary(p.container, witnessRows)
        : voyageSummary(
            p.container,
            good.map((r) => ({
              node: r.node,
              seq: r.seq,
              ts: r.ts,
              t_air_c: r.t_air_c,
              hash: readingHash(r),
            }))
          );
    const same = canonicalize(mine) === canonicalize(claimed);
    add(
      level < 3
        ? 'Voyage summary matches the agreed record'
        : 'Voyage summary matches the readings',
      same,
      same
        ? `${claimed.count} ${level < 3 ? `${WITNESS_LEVELS[level].name.toLowerCase()} rows` : 'readings'}, ${claimed.degreeMinutes} degree-minutes over the limit, max ${(claimed.maxTempCenti / 100).toFixed(2)} °C`
        : `recomputed ${JSON.stringify(mine)} but pack says ${JSON.stringify(claimed)}`
    );
    const keys =
      p.agreement?.terms.nodeKeys ??
      Object.keys(p.nodes)
        .sort()
        .map((n) => p.nodes[n as NodeId]!);
    const valid = p.summary.sigs.filter(
      (s) => keys[s.keyIndex] && verifyHex(s.signature, summaryMessage(claimed), keys[s.keyIndex]!)
    );
    const unique = new Set(valid.map((s) => s.keyIndex)).size;
    add(
      level < 3 ? 'Summary signed by 2 of 3 agreed keys' : 'Summary signed by 2 of 3 nodes',
      unique >= 2,
      level < 3
        ? `${unique} distinct signatures (bridge, forwarder, buyer) over the summary`
        : `${unique} distinct node signatures over the summary`
    );
  }

  // 6. Handover reports hash to what was anchored.
  for (const h of p.handovers) {
    if (!h.report || !h.reportHash) continue;
    const same = blake2b256Hex(canonicalBytes(h.report)) === h.reportHash;
    add(
      `Handover "${h.stage}" report`,
      same,
      same
        ? `hash ${h.reportHash.slice(0, 16)}…${h.anchorTx ? ` anchored in tx ${h.anchorTx.slice(0, 12)}…` : ' (not anchored)'}`
        : 'report does not match its hash'
    );
  }

  return { ok: checks.every((c) => c.ok), checks };
}
