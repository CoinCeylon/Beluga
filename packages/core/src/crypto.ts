import * as ed from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

ed.hashes.sha512 = sha512;

export { bytesToHex, hexToBytes };

export const GENESIS_PREV = "0".repeat(64);

export function blake2b256Hex(data: Uint8Array): string {
  return bytesToHex(blake2b(data, { dkLen: 32 }));
}

export function newSecretKeyHex(): string {
  return bytesToHex(ed.utils.randomSecretKey());
}

export function publicKeyHex(secretHex: string): string {
  return bytesToHex(ed.getPublicKey(hexToBytes(secretHex)));
}

export function signHex(message: Uint8Array, secretHex: string): string {
  return bytesToHex(ed.sign(message, hexToBytes(secretHex)));
}

export function verifyHex(sigHex: string, message: Uint8Array, publicHex: string): boolean {
  try {
    return ed.verify(hexToBytes(sigHex), message, hexToBytes(publicHex));
  } catch {
    return false;
  }
}
