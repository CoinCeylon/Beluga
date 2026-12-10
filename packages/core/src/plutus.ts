// Minimal Plutus Data CBOR encoder. It produces exactly the bytes that Aiken's
// cbor.serialise (the serialise_data builtin) produces, so off-chain signers
// and the on-chain validator agree on the message.
import { bytesToHex, hexToBytes } from './crypto.ts';

export type PlutusData =
  | { int: bigint | number }
  | { bytes: Uint8Array | string } // string = hex
  | { list: PlutusData[] }
  | { constr: number; fields: PlutusData[] };

function head(major: number, n: bigint): number[] {
  const m = major << 5;
  if (n < 24n) return [m | Number(n)];
  if (n < 0x100n) return [m | 24, Number(n)];
  if (n < 0x10000n) return [m | 25, Number(n >> 8n), Number(n & 0xffn)];
  if (n < 0x100000000n) return [m | 26, ...[24n, 16n, 8n, 0n].map((s) => Number((n >> s) & 0xffn))];
  if (n < 0x10000000000000000n)
    return [m | 27, ...[56n, 48n, 40n, 32n, 24n, 16n, 8n, 0n].map((s) => Number((n >> s) & 0xffn))];
  throw new Error('integer too large for this encoder');
}

function encodeList(items: PlutusData[]): number[] {
  if (items.length === 0) return [0x80];
  return [0x9f, ...items.flatMap(enc), 0xff];
}

function enc(d: PlutusData): number[] {
  if ('int' in d) {
    const n = BigInt(d.int);
    return n >= 0n ? head(0, n) : head(1, -1n - n);
  }
  if ('bytes' in d) {
    const b = typeof d.bytes === 'string' ? hexToBytes(d.bytes) : d.bytes;
    if (b.length <= 64) return [...head(2, BigInt(b.length)), ...b];
    const out = [0x5f];
    for (let i = 0; i < b.length; i += 64) {
      const c = b.slice(i, i + 64);
      out.push(...head(2, BigInt(c.length)), ...c);
    }
    return [...out, 0xff];
  }
  if ('list' in d) return encodeList(d.list);
  const i = d.constr;
  const tag = i < 7 ? 121 + i : i < 128 ? 1280 + (i - 7) : null;
  if (tag === null) throw new Error('constructor index too large for this encoder');
  return [...head(6, BigInt(tag)), ...encodeList(d.fields)];
}

export function plutusCbor(d: PlutusData): Uint8Array {
  return Uint8Array.from(enc(d));
}

export const plutusCborHex = (d: PlutusData) => bytesToHex(plutusCbor(d));

const utf8 = (s: string) => new TextEncoder().encode(s);

/** The voyage summary the nodes sign for the escrow (matches Summary in contracts/aiken/lib/beluga/types.ak). */
export interface VoyageSummary {
  container: string;
  readingsRoot: string; // hex, 32 bytes
  degreeMinutes: number;
  maxTempCenti: number;
  count: number;
}

export function summaryData(s: VoyageSummary): PlutusData {
  return {
    constr: 0,
    fields: [
      { bytes: utf8(s.container) },
      { bytes: s.readingsRoot },
      { int: Math.round(s.degreeMinutes) },
      { int: Math.round(s.maxTempCenti) },
      { int: s.count },
    ],
  };
}

export const summaryMessage = (s: VoyageSummary) => plutusCbor(summaryData(s));
