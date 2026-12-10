import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GENESIS_PREV, newSecretKeyHex, publicKeyHex } from './crypto.ts';
import { signReading } from './reading.ts';
import { satBytes, satelliteBody, signSatellite, verifySatellite } from './satellite.ts';

const keys = { A: newSecretKeyHex(), B: newSecretKeyHex(), C: newSecretKeyHex() };
const pubs = { A: publicKeyHex(keys.A), B: publicKeyHex(keys.B), C: publicKeyHex(keys.C) };
const reading = (node: 'A' | 'B' | 'C', seq: number, t: number) =>
  signReading(
    {
      v: 1,
      container: 'MSKU1',
      node,
      seq,
      ts: `2026-12-05T0${seq}:00:00Z`,
      t_air_c: t,
      t_probe_c: t,
      rh: 70,
      case_c: 12,
      door: false,
      tilt_deg: 1,
      lat: 10,
      lon: 60,
      prev: GENESIS_PREV,
    },
    keys[node]
  );

test('hourly satellite summary is small, signed by the nodes and tamper-evident', () => {
  const rs = [1, 2].flatMap((s) => [
    reading('A', s, -22),
    reading('B', s, -21.8),
    reading('C', s, -21.5),
  ]);
  const body = satelliteBody('MSKU1', '2026-12-05T03:00:00Z', rs)!;
  assert.equal(body.n, 6);
  assert.equal(body.hi, -21.8);
  const ping = signSatellite(body, { A: keys.A, B: keys.B });
  assert.deepEqual(verifySatellite(ping, pubs), ['A', 'B']);
  assert.ok(satBytes(ping) < 300, `${satBytes(ping)} bytes`);
  assert.deepEqual(verifySatellite({ ...ping, hi: -25 }, pubs), []);
});
