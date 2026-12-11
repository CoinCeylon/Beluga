import assert from 'node:assert/strict';
import { test } from 'node:test';
import { witnessSourceMatches, witnessSummary, type WitnessRow } from './witness.ts';

const rows = (temps: number[], source = 'carrier:MSKU1234567'): WitnessRow[] =>
  temps.map((t, i) => ({
    source,
    ts: new Date(Date.UTC(2026, 11, 1, i)).toISOString(),
    temp_c: t,
  }));

test('a cold reefer record has no degree-minutes over the limit', () => {
  const s = witnessSummary('MSKU1234567', rows([-22, -21.5, -21.8, -22.1]));
  assert.equal(s.degreeMinutes, 0);
  assert.equal(s.count, 4);
});

test('a warm hour in the reefer record counts against the seller', () => {
  const s = witnessSummary('MSKU1234567', rows([-22, -15, -22]));
  assert.equal(s.degreeMinutes, 180); // 3 °C over -18 for 60 minutes
  assert.equal(s.maxTempCenti, -1500);
});

test('the summary changes when one reading in the record changes', () => {
  const a = witnessSummary('MSKU1234567', rows([-22, -21, -22]));
  const b = witnessSummary('MSKU1234567', rows([-22, -21.1, -22]));
  assert.notEqual(a.readingsRoot, b.readingsRoot);
});

test('each level reads only its own source', () => {
  assert.ok(witnessSourceMatches(2, 'carrier:MSKU1234567'));
  assert.ok(!witnessSourceMatches(2, 'logger:abc'));
  assert.ok(!witnessSourceMatches(2, 'manual:countersigned'));
  assert.ok(witnessSourceMatches(1, 'logger:abc'));
  assert.ok(witnessSourceMatches(0, 'manual:countersigned'));
  assert.ok(!witnessSourceMatches(0, 'manual:pending'));
  assert.ok(!witnessSourceMatches(3, 'carrier:MSKU1234567'));
});

import { newSecretKeyHex, publicKeyHex, signHex } from './crypto.ts';
import { verifyEvidence, type EvidencePack } from './evidence.ts';
import { summaryMessage } from './plutus.ts';

function levelTwoPack() {
  const sks = [newSecretKeyHex(), newSecretKeyHex(), newSecretKeyHex()];
  const feed = rows([-22, -21, -16, -22]);
  const summary = witnessSummary('MSKU1234567', feed);
  const sig = (i: number) => ({
    node: ['bridge', 'forwarder', 'buyer'][i],
    keyIndex: i,
    signature: signHex(summaryMessage(summary), sks[i]),
  });
  const pack: EvidencePack = {
    format: 'beluga-evidence/1',
    container: 'MSKU1234567',
    generatedAt: new Date().toISOString(),
    nodes: {},
    readings: [],
    attestations: [],
    summary: {
      summary: { ...summary, upToSeq: -1, upToTs: feed.at(-1)!.ts },
      sigs: [sig(0), sig(1)],
    },
    handovers: [],
    agreement: {
      terms: { nodeKeys: sks.map(publicKeyHex), witnessLevel: 2 },
      lockTx: null,
      settleTx: null,
    },
    secondWitness: feed.map((r) => ({
      source: r.source,
      ts: r.ts,
      supply_c: null,
      return_c: r.temp_c,
      setpoint_c: -22,
      alarms: [],
    })),
  };
  return pack;
}

test('a level 2 evidence pack verifies against the reefer feed and the agreed keys', () => {
  const v = verifyEvidence(levelTwoPack());
  assert.ok(v.ok, JSON.stringify(v.checks.filter((c) => !c.ok)));
});

test('changing one reefer reading in a level 2 pack fails the summary check', () => {
  const p = levelTwoPack();
  p.secondWitness![2].return_c = -21;
  const v = verifyEvidence(p);
  assert.ok(v.checks.some((c) => c.name === 'Voyage summary matches the agreed record' && !c.ok));
});

test('one signature is not enough at level 2', () => {
  const p = levelTwoPack();
  p.summary!.sigs = p.summary!.sigs.slice(0, 1);
  assert.ok(!verifyEvidence(p).ok);
});
