// At sea there is no mobile signal inside a steel container. The planned link is
// an Iridium Certus 100 modem (RockREMOTE Mini) with its antenna outside the
// container: about 22 kbps up and USD 35 a month for 1 MB. That only fits a small
// hourly summary, signed by the nodes; the full logs still sync at the next port.
// The demo sends the same message over HTTP and labels it as simulated.
import { canonicalBytes, canonicalize } from './canonical.ts';
import { agree } from './consensus.ts';
import { signHex, verifyHex } from './crypto.ts';
import type { NodeId, Reading } from './reading.ts';

export interface SatBody {
  v: 1;
  c: string; // container
  t: string; // end of the hour covered (UTC)
  n: number; // readings in the hour, all nodes
  lo: number; // min trusted air temperature, °C
  hi: number; // max
  avg: number; // mean
  door: number; // door-open readings
  tilt: number; // tilt events (> 30°)
  seq: number; // last sequence number covered
}

export interface SatPing extends SatBody {
  sigs: { n: NodeId; s: string }[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Builds the hour's summary from the readings the nodes hold. Returns null if no step had 2 nodes agreeing. */
export function satelliteBody(
  container: string,
  hourEnd: string,
  readings: Reading[]
): SatBody | null {
  const bySeq = new Map<number, Reading[]>();
  for (const r of readings) {
    if (!bySeq.has(r.seq)) bySeq.set(r.seq, []);
    bySeq.get(r.seq)!.push(r);
  }
  const vals = [...bySeq.values()]
    .map((rs) => agree(rs[0].ts, rs).value)
    .filter((v): v is number => v !== null);
  if (!vals.length) return null;
  return {
    v: 1,
    c: container,
    t: hourEnd,
    n: readings.length,
    lo: r1(Math.min(...vals)),
    hi: r1(Math.max(...vals)),
    avg: r1(vals.reduce((a, b) => a + b, 0) / vals.length),
    door: readings.filter((r) => r.door && r.node === 'A').length,
    tilt: readings.filter((r) => r.tilt_deg > 30).length,
    seq: Math.max(...readings.map((r) => r.seq)),
  };
}

export function signSatellite(body: SatBody, keys: Partial<Record<NodeId, string>>): SatPing {
  const msg = canonicalBytes(body);
  return {
    ...body,
    sigs: (Object.entries(keys) as [NodeId, string][]).map(([n, k]) => ({ n, s: signHex(msg, k) })),
  };
}

/** Nodes whose signature over the summary checks out against their registered key. */
export function verifySatellite(p: SatPing, pubkeys: Partial<Record<NodeId, string>>): NodeId[] {
  const { sigs, ...body } = p;
  const msg = canonicalBytes(body as SatBody);
  return [
    ...new Set(
      sigs.filter((x) => pubkeys[x.n] && verifyHex(x.s, msg, pubkeys[x.n]!)).map((x) => x.n)
    ),
  ].sort();
}

/** Bytes on the satellite link: the compact JSON body plus each signature as 64 raw bytes and a node letter. */
export const satBytes = ({ sigs, ...body }: SatPing) =>
  new TextEncoder().encode(canonicalize(body)).length + sigs.length * 65;
