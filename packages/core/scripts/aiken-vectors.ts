// Prints Aiken test constants: three fixed test node keys and their signatures
// over a sample voyage summary. Test keys only; never use them for real nodes.
import {
  blake2b256Hex,
  bytesToHex,
  publicKeyHex,
  signHex,
  summaryMessage,
  type VoyageSummary,
} from '../src/index.ts';

const sks = ['11', '22', '33'].map((b) => b.repeat(32));
const good: VoyageSummary = {
  container: 'MSKU1234567',
  readingsRoot: blake2b256Hex(new TextEncoder().encode('demo')),
  degreeMinutes: 120,
  maxTempCenti: -1650,
  count: 1008,
};
const msg = summaryMessage(good);
console.log(`// message cbor: ${bytesToHex(msg)}`);
console.log(`const readings_root = #"${good.readingsRoot}"`);
sks.forEach((sk, i) => console.log(`const node_key_${i} = #"${publicKeyHex(sk)}"`));
sks.forEach((sk, i) => console.log(`const sig_${i} = #"${signHex(msg, sk)}"`));
console.log(`const msg_cbor = #"${bytesToHex(msg)}"`);
