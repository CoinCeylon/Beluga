import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GENESIS_PREV,
  NODE_IDS,
  blake2b256Hex,
  canonicalBytes,
  newSecretKeyHex,
  publicKeyHex,
  readingHash,
  signAttestation,
  signHex,
  signReading,
  summaryMessage,
  verifyEvidence,
  voyageSummary,
  type EvidencePack,
  type NodeId,
  type Reading,
} from './index.ts';

function makePack(): EvidencePack {
  const sk = Object.fromEntries(NODE_IDS.map((n) => [n, newSecretKeyHex()])) as Record<
    NodeId,
    string
  >;
  const nodes = Object.fromEntries(NODE_IDS.map((n) => [n, publicKeyHex(sk[n])])) as Record<
    NodeId,
    string
  >;
  const prev: Record<string, string> = { A: GENESIS_PREV, B: GENESIS_PREV, C: GENESIS_PREV };
  const readings: Reading[] = [];
  for (let seq = 1; seq <= 6; seq++) {
    for (const node of NODE_IDS) {
      const t = seq === 4 ? -15 : -21.5; // one warm step
      const r = signReading(
        {
          v: 1,
          container: 'MSKU1',
          node,
          seq,
          ts: new Date(Date.UTC(2026, 11, 1, 0, seq * 30)).toISOString(),
          t_air_c: t,
          t_probe_c: t - 0.5,
          rh: 71,
          case_c: 11,
          door: false,
          tilt_deg: 1.2,
          lat: 7.1,
          lon: 79.8,
          prev: prev[node],
        },
        sk[node]
      );
      prev[node] = readingHash(r);
      readings.push(r);
    }
  }
  const attestations = readings.flatMap((r) =>
    NODE_IDS.filter((n) => n !== r.node).map((by) => signAttestation(by, r, sk[by]))
  );
  const upToSeq = 5;
  const s = voyageSummary(
    'MSKU1',
    readings
      .filter((r) => r.seq <= upToSeq)
      .map((r) => ({
        node: r.node,
        seq: r.seq,
        ts: r.ts,
        t_air_c: r.t_air_c,
        hash: readingHash(r),
      }))
  );
  const sigs = (['A', 'C'] as NodeId[]).map((n) => ({
    node: n,
    keyIndex: NODE_IDS.indexOf(n),
    signature: signHex(summaryMessage(s), sk[n]),
  }));
  const report = { container: 'MSKU1', stage: 'sealed', trusted_temp_c: -21.5 };
  return {
    format: 'beluga-evidence/1',
    container: 'MSKU1',
    generatedAt: new Date().toISOString(),
    nodes,
    readings,
    attestations,
    summary: { summary: { ...s, upToSeq }, sigs },
    handovers: [
      {
        stage: 'sealed',
        report,
        reportHash: blake2b256Hex(canonicalBytes(report)),
        anchorTx: 'ab'.repeat(32),
      },
    ],
    agreement: { terms: { nodeKeys: NODE_IDS.map((n) => nodes[n]) }, lockTx: null, settleTx: null },
  };
}

test('a genuine evidence pack verifies', () => {
  const v = verifyEvidence(makePack());
  assert.ok(v.ok, JSON.stringify(v.checks.filter((c) => !c.ok)));
  assert.ok(v.checks.length >= 7);
});

test('editing a temperature breaks the signature, the chain and the summary', () => {
  const p = makePack();
  p.readings[10] = { ...p.readings[10], t_air_c: -22 }; // someone hides the warm step
  const failed = verifyEvidence(p)
    .checks.filter((c) => !c.ok)
    .map((c) => c.name);
  assert.ok(failed.includes('Reading signatures'));
  assert.ok(failed.includes('Hash chains'));
  assert.ok(failed.includes('Voyage summary matches the readings'));
});

test('deleting a reading breaks the hash chain', () => {
  const p = makePack();
  p.readings = p.readings.filter((r) => !(r.node === 'B' && r.seq === 3));
  const failed = verifyEvidence(p)
    .checks.filter((c) => !c.ok)
    .map((c) => c.name);
  assert.ok(failed.includes('Hash chains'));
});

test('a changed handover report no longer matches its anchored hash', () => {
  const p = makePack();
  (p.handovers[0].report as { trusted_temp_c: number }).trusted_temp_c = -25;
  assert.equal(verifyEvidence(p).checks.find((c) => c.name.startsWith('Handover'))!.ok, false);
});
