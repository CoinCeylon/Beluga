import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalize } from './canonical.ts';
import { agree } from './consensus.ts';
import { GENESIS_PREV, newSecretKeyHex, publicKeyHex } from './crypto.ts';
import {
  readingHash,
  signAttestation,
  signReading,
  verifyAttestation,
  verifyReading,
  type UnsignedReading,
} from './reading.ts';
import { scoreRisk } from './risk.ts';

test('canonicalize sorts keys and drops whitespace', () => {
  assert.equal(
    canonicalize({ b: 1, a: [true, null, 'x'], c: { z: 1, y: 2 } }),
    '{"a":[true,null,"x"],"b":1,"c":{"y":2,"z":1}}'
  );
});

const body: UnsignedReading = {
  v: 1,
  container: 'MSKU1234567',
  node: 'B',
  seq: 1,
  ts: '2026-12-08T09:14:00Z',
  t_air_c: -19.4,
  t_probe_c: -20.1,
  rh: 71.2,
  case_c: 12.5,
  door: false,
  tilt_deg: 1.8,
  prev: GENESIS_PREV,
};

test('sign and verify a reading; tampering breaks it', () => {
  const sk = newSecretKeyHex();
  const pk = publicKeyHex(sk);
  const r = signReading(body, sk);
  assert.ok(verifyReading(r, pk));
  assert.ok(!verifyReading({ ...r, t_air_c: -25 }, pk));
  assert.equal(readingHash(r), readingHash(body));
});

test('attestation verifies with the attester key', () => {
  const skA = newSecretKeyHex();
  const r = signReading(body, newSecretKeyHex());
  const a = signAttestation('A', r, skA);
  assert.ok(verifyAttestation(a, publicKeyHex(skA)));
  assert.ok(!verifyAttestation({ ...a, hash: '00'.repeat(32) }, publicKeyHex(skA)));
});

test('2-of-3 agreement flags the odd node out', () => {
  const p = agree('t', [
    { node: 'A', t_air_c: -20 },
    { node: 'B', t_air_c: -20.6 },
    { node: 'C', t_air_c: -5 },
  ]);
  assert.equal(p.status, 'trusted');
  assert.deepEqual(p.outliers, ['C']);
  assert.equal(p.value, -20.3);
  assert.equal(
    agree('t', [
      { node: 'A', t_air_c: -20 },
      { node: 'B', t_air_c: -10 },
      { node: 'C', t_air_c: 0 },
    ]).status,
    'disagreement'
  );
});

test('risk bands from degree-minutes', () => {
  const t0 = Date.parse('2026-12-08T00:00:00Z');
  const pts = (vals: number[]) =>
    vals.map((v, i) => ({ ts: new Date(t0 + i * 30 * 60000).toISOString(), value: v }));
  assert.equal(scoreRisk(pts([-22, -22, -22])).band, 'Good');
  const bad = scoreRisk(pts([-22, -10, -10, -22])); // 2 x 30 min at 8 degrees over = 480
  assert.equal(bad.degreeMinutes, 480);
  assert.equal(bad.band, 'At risk');
});

import { blake2b256Hex, bytesToHex } from './crypto.ts';
import { summaryMessage } from './plutus.ts';

test('summary CBOR matches the Aiken test vector', () => {
  const msg = summaryMessage({
    container: 'MSKU1234567',
    readingsRoot: blake2b256Hex(new TextEncoder().encode('demo')),
    degreeMinutes: 120,
    maxTempCenti: -1650,
    count: 1008,
  });
  assert.equal(
    bytesToHex(msg),
    'd8799f4b4d534b55313233343536375820ed12e5be646834f46b3e5a24ce5b96b06ffaa2f8af6313cb6e4693af4655d08f18783906711903f0ff'
  );
});

import { hqlDays, predictShelfLife } from './shelflife.ts';

test('shelf life: warm hours cost more than cold ones', () => {
  assert.equal(Math.round(hqlDays(-18)), 365);
  const t0 = Date.parse('2026-12-01T00:00:00Z');
  const series = (v: number) =>
    Array.from({ length: 49 }, (_, i) => ({
      ts: new Date(t0 + i * 3600000).toISOString(),
      value: v,
    }));
  const cold = predictShelfLife(series(-22)),
    warm = predictShelfLife(series(-5));
  assert.ok(warm.usedPct > cold.usedPct * 10);
  assert.equal(cold.extraLossDays, 0);
});

test('risk bands follow the agreed payout bands, boundaries as in the escrow', async () => {
  const { riskConfigFromBands } = await import('./risk.ts');
  const cfg = riskConfigFromBands([
    { maxDegreeMinutes: 60, sellerPct: 100 },
    { maxDegreeMinutes: 240, sellerPct: 90 },
    { maxDegreeMinutes: 900, sellerPct: 50 },
  ]);
  const ts = (m: number) => new Date(Date.UTC(2026, 11, 1) + m * 60000).toISOString();
  // 30 min at 2 degrees over = 60 degree-minutes: still the first band (<= 60).
  assert.equal(
    scoreRisk(
      [
        { ts: ts(0), value: -16 },
        { ts: ts(30), value: -22 },
      ],
      cfg
    ).payoutPct,
    100
  );
  // 30 min at 6 over = 180: second band.
  const r = scoreRisk(
    [
      { ts: ts(0), value: -12 },
      { ts: ts(30), value: -22 },
    ],
    cfg
  );
  assert.equal(r.band, 'Watch');
  assert.equal(r.payoutPct, 90);
});
