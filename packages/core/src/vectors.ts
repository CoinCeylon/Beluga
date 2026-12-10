// Shared test vectors for anyone porting a node (ESP32, Python on a Pi): docs/test-vectors.json.
// Regenerate with `pnpm --filter @beluga/core vectors`; the core test fails if the file and the code disagree.
import { canonicalize } from './canonical.ts';
import { blake2b256Hex, GENESIS_PREV, publicKeyHex, signHex } from './crypto.ts';
import { readingHash, signAttestation, signReading, type UnsignedReading } from './reading.ts';
import { satelliteBody, signSatellite } from './satellite.ts';

// RFC 8032 section 7.1, tests 1 and 2: public test keys, never use them for anything real.
export const VECTOR_KEYS = {
  A: '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
  B: '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
} as const;

export function buildVectors() {
  const canonical = [
    { input: { b: 2, a: 1 }, output: '' },
    { input: { t: -19.75, n: 22, z: 0.1, neg0: -0 }, output: '' },
    { input: { door: false, text: 'Colombo → Rotterdam', list: [3, 1, 2] }, output: '' },
    { input: { nested: { y: null, x: [{ b: 1, a: 2 }] } }, output: '' },
  ].map((c) => ({ ...c, output: canonicalize(c.input) }));

  const r1body: UnsignedReading = {
    v: 1,
    container: 'MSKU1234567',
    node: 'A',
    seq: 1,
    ts: '2026-12-01T06:00:00.000Z',
    t_air_c: -21.94,
    t_probe_c: -22.1,
    rh: 71.5,
    case_c: 11.2,
    door: false,
    tilt_deg: 0.8,
    lat: 6.94,
    lon: 79.84,
    prev: GENESIS_PREV,
  };
  const r1 = signReading(r1body, VECTOR_KEYS.A);
  const r2body: UnsignedReading = {
    ...r1body,
    seq: 2,
    ts: '2026-12-01T06:30:00.000Z',
    t_air_c: -22,
    t_probe_c: -22.05,
    prev: readingHash(r1),
  };
  const r2 = signReading(r2body, VECTOR_KEYS.A);
  const att = signAttestation('B', r1, VECTOR_KEYS.B);

  const sat = satelliteBody('MSKU1234567', '2026-12-01T07:00:00.000Z', [r1, r2])!;
  const satPing = signSatellite(sat, { A: VECTOR_KEYS.A, B: VECTOR_KEYS.B });

  const reading = (r: typeof r1) => {
    const { sig, ...body } = r;
    return { body, canonical: canonicalize(body), hash: readingHash(r), sig };
  };
  return {
    format: 'beluga-test-vectors/1',
    note: 'Reproduce every field byte for byte. Keys are the public RFC 8032 test keys: never use them on a real node.',
    algorithms: {
      canonical:
        'JSON, object keys sorted by UTF-16 code unit, no whitespace, numbers as JavaScript prints them, UTF-8 bytes',
      hash: 'BLAKE2b with a 32-byte digest over the canonical bytes, lower-case hex',
      signature: 'Ed25519 (RFC 8032) over the canonical bytes, lower-case hex',
      genesis_prev: GENESIS_PREV,
    },
    keys: Object.fromEntries(
      Object.entries(VECTOR_KEYS).map(([n, sk]) => [n, { secret: sk, public: publicKeyHex(sk) }])
    ),
    canonical,
    readings: [reading(r1), reading(r2)],
    attestation: {
      by: 'B',
      over: 'A#1',
      body: { container: att.container, node: att.node, seq: att.seq, hash: att.hash },
      canonical: canonicalize({
        container: att.container,
        node: att.node,
        seq: att.seq,
        hash: att.hash,
      }),
      sig: att.sig,
    },
    satellite: { body: sat, canonical: canonicalize(sat), sigs: satPing.sigs },
    blake2b_empty: blake2b256Hex(new Uint8Array()),
    sign_empty_by_A: signHex(new Uint8Array(), VECTOR_KEYS.A),
  };
}

if (process.argv[1]?.endsWith('vectors.ts') && process.argv.includes('--write')) {
  const { writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const out = join(import.meta.dirname, '../../../docs/test-vectors.json');
  writeFileSync(out, JSON.stringify(buildVectors(), null, 2) + '\n');
  console.log('wrote', out);
}
