import { canonicalBytes } from './canonical.ts';
import { blake2b256Hex, signHex, verifyHex } from './crypto.ts';

export type NodeId = 'A' | 'B' | 'C';
export const NODE_IDS: NodeId[] = ['A', 'B', 'C'];

/** Where each node sits in the reefer. Temperature differs by 4–7 °C across a loaded container, worst at the door. */
export const NODE_POSITIONS: Record<NodeId, string> = {
  A: 'front, near the reefer unit',
  B: 'middle of the load',
  C: 'door end, warmest spot',
};

/** One signed sensor reading, as a node sends it. Matches the interface contract in guide 11. */
export interface Reading {
  v: 1;
  container: string;
  node: NodeId;
  seq: number;
  ts: string; // ISO 8601, voyage time
  t_air_c: number;
  t_probe_c: number;
  rh: number;
  case_c: number;
  door: boolean;
  tilt_deg: number;
  lat?: number;
  lon?: number;
  prev: string; // blake2b-256 hex of the previous reading from this node
  sig: string; // ed25519 hex over canonical JSON without sig
}

export type UnsignedReading = Omit<Reading, 'sig'>;

export function readingBody(r: Reading | UnsignedReading): UnsignedReading {
  const { sig: _sig, ...body } = r as Reading;
  return body;
}

/** Hash of a reading = blake2b-256 over canonical JSON without the signature. */
export function readingHash(r: Reading | UnsignedReading): string {
  return blake2b256Hex(canonicalBytes(readingBody(r)));
}

export function signReading(body: UnsignedReading, secretHex: string): Reading {
  return { ...body, sig: signHex(canonicalBytes(body), secretHex) };
}

export function verifyReading(r: Reading, publicHex: string): boolean {
  return verifyHex(r.sig, canonicalBytes(readingBody(r)), publicHex);
}

/** A node's countersignature over another node's reading (the "attest" topic). */
export interface Attestation {
  container: string;
  by: NodeId;
  node: NodeId;
  seq: number;
  hash: string;
  sig: string; // ed25519 by `by` over canonical {container,node,seq,hash}
}

export function attestBody(a: Omit<Attestation, 'sig' | 'by'>) {
  return { container: a.container, node: a.node, seq: a.seq, hash: a.hash };
}

export function signAttestation(by: NodeId, r: Reading, secretHex: string): Attestation {
  const body = attestBody({
    container: r.container,
    node: r.node,
    seq: r.seq,
    hash: readingHash(r),
  });
  return { ...body, by, sig: signHex(canonicalBytes(body), secretHex) };
}

export function verifyAttestation(a: Attestation, publicHex: string): boolean {
  return verifyHex(a.sig, canonicalBytes(attestBody(a)), publicHex);
}
