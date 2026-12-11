import {
  newSecretKeyHex,
  publicKeyHex,
  signHex,
  summaryMessage,
  WITNESS_SIGNERS,
  witnessSourceMatches,
  type VoyageSummary,
  type WitnessLevel,
  type WitnessRow,
  type WitnessSigner,
} from '@beluga/core';
import 'server-only';
import { db } from './db';

// Levels 0 to 2 of the witness ladder (packages/core/src/witness.ts). The escrow checks any 2 of the 3 keys in the
// agreement, so here those keys are: the integration bridge, which signs the summary it computed from the agreed
// record, and the forwarder and the buyer, who each confirm that summary with a fingerprint. The Aiken contract is
// the same one as at level 3; only the keys written into the agreement differ.
//
// Demo custody: Beluga holds these three ed25519 keys, like the demo wallets, and a fingerprint unlocks each
// party's key. In production the bridge key lives in the carrier's gateway and each company signs in its own wallet.

function secretFor(name: WitnessSigner): string {
  const row = db.prepare('SELECT secret FROM witness_keys WHERE name=?').get(name) as
    { secret: string } | undefined;
  if (row) return row.secret;
  const secret = newSecretKeyHex();
  db.prepare('INSERT OR IGNORE INTO witness_keys (name, secret, created_at) VALUES (?,?,?)').run(
    name,
    secret,
    new Date().toISOString()
  );
  return (
    db.prepare('SELECT secret FROM witness_keys WHERE name=?').get(name) as { secret: string }
  ).secret;
}

/** The three public keys written into the agreement at levels 0 to 2, in the escrow's key order. */
export const witnessKeys = () => WITNESS_SIGNERS.map((n) => publicKeyHex(secretFor(n)));

export function signAsWitness(name: WitnessSigner, s: VoyageSummary) {
  return {
    node: name,
    keyIndex: WITNESS_SIGNERS.indexOf(name),
    signature: signHex(summaryMessage(s), secretFor(name)),
  };
}

/** The agreed record at levels 0 to 2: one temperature per row, return air first (closest to the cargo). */
export function witnessRows(container: string, level: WitnessLevel, upTo?: string): WitnessRow[] {
  const rows = db
    .prepare(
      'SELECT source, ts, supply_c, return_c FROM reefer_telemetry WHERE container=? AND ts<=? ORDER BY ts, source'
    )
    .all(container, upTo ?? '9999') as {
    source: string;
    ts: string;
    supply_c: number | null;
    return_c: number | null;
  }[];
  return rows
    .filter((r) => witnessSourceMatches(level, r.source))
    .map((r) => ({ source: r.source, ts: r.ts, temp_c: (r.return_c ?? r.supply_c)! }))
    .filter((r) => Number.isFinite(r.temp_c));
}
