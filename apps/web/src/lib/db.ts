import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import 'server-only';

const DIR = process.env.BELUGA_DATA ?? join(process.cwd(), 'data');
mkdirSync(DIR, { recursive: true });

const g = globalThis as unknown as { __belugaDb?: DatabaseSync };

function open() {
  // timeout: wait for a lock instead of failing. `next build` opens the database from several workers at once.
  const db = new DatabaseSync(join(DIR, 'beluga.db'), { timeout: 10_000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS nodes (
      container TEXT NOT NULL, node TEXT NOT NULL, pubkey TEXT NOT NULL,
      PRIMARY KEY (container, node)
    );
    CREATE TABLE IF NOT EXISTS readings (
      container TEXT NOT NULL, node TEXT NOT NULL, seq INTEGER NOT NULL, ts TEXT NOT NULL,
      t_air REAL, t_probe REAL, rh REAL, case_c REAL, door INTEGER, tilt REAL, lat REAL, lon REAL,
      hash TEXT NOT NULL, prev TEXT NOT NULL, sig TEXT NOT NULL,
      sig_ok INTEGER NOT NULL, chain_ok INTEGER NOT NULL, received_at TEXT NOT NULL,
      PRIMARY KEY (container, node, seq)
    );
    CREATE TABLE IF NOT EXISTS attestations (
      container TEXT NOT NULL, by_node TEXT NOT NULL, node TEXT NOT NULL, seq INTEGER NOT NULL,
      hash TEXT NOT NULL, sig TEXT NOT NULL, ok INTEGER NOT NULL,
      PRIMARY KEY (container, by_node, node, seq)
    );
    CREATE TABLE IF NOT EXISTS trusted (
      container TEXT NOT NULL, seq INTEGER NOT NULL, ts TEXT NOT NULL,
      value REAL, status TEXT NOT NULL, agreeing TEXT NOT NULL, outliers TEXT NOT NULL,
      PRIMARY KEY (container, seq)
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, container TEXT NOT NULL, ts TEXT NOT NULL,
      kind TEXT NOT NULL, node TEXT, detail TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, role TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL,
      transports TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agreements (
      container TEXT PRIMARY KEY, terms TEXT NOT NULL, amount_lovelace INTEGER NOT NULL,
      seller_at TEXT, forwarder_at TEXT, buyer_at TEXT,
      lock_tx TEXT, settle_tx TEXT, settle_json TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS handovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, container TEXT NOT NULL, stage TEXT NOT NULL,
      from_role TEXT NOT NULL, to_role TEXT NOT NULL, report TEXT, report_hash TEXT,
      from_at TEXT, to_at TEXT, anchor_tx TEXT, created_at TEXT NOT NULL,
      UNIQUE (container, stage)
    );
    CREATE TABLE IF NOT EXISTS summaries (
      container TEXT PRIMARY KEY, summary TEXT NOT NULL, sigs TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sat_pings (
      container TEXT NOT NULL, t TEXT NOT NULL, json TEXT NOT NULL, nodes TEXT NOT NULL, bytes INTEGER NOT NULL, received_at TEXT NOT NULL,
      PRIMARY KEY (container, t)
    );
    CREATE TABLE IF NOT EXISTS midnight_proofs (
      container TEXT PRIMARY KEY, json TEXT NOT NULL, received_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, role TEXT NOT NULL, org TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY, role TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, account_id TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reefer_telemetry (
      container TEXT NOT NULL, source TEXT NOT NULL, ts TEXT NOT NULL,
      supply_c REAL, return_c REAL, setpoint_c REAL, alarms TEXT NOT NULL, lat REAL, lon REAL, received_at TEXT NOT NULL,
      PRIMARY KEY (container, source, ts)
    );
    CREATE TABLE IF NOT EXISTS witness_keys (
      name TEXT PRIMARY KEY, secret TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS manual_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT, container TEXT NOT NULL, ts TEXT NOT NULL, temp_c REAL NOT NULL,
      note TEXT, by_role TEXT NOT NULL, by_account TEXT NOT NULL, created_at TEXT NOT NULL,
      countersigned_by TEXT, countersigned_at TEXT
    );
    CREATE TABLE IF NOT EXISTS control (
      container TEXT PRIMARY KEY, json TEXT NOT NULL
    );
  `);
  // Columns added after the first release; ALTER fails harmlessly when they already exist.
  for (const col of ['disputed_by TEXT', 'dispute_reason TEXT', 'disputed_at TEXT']) {
    try {
      db.exec(`ALTER TABLE handovers ADD COLUMN ${col}`);
    } catch {
      /* already there */
    }
  }
  // Passkeys belong to an account now. Old role-only passkeys (from before accounts) can no longer sign anything.
  try {
    db.exec('ALTER TABLE passkeys ADD COLUMN account_id TEXT');
  } catch {
    /* already there */
  }
  // A company can pay and be paid from its own Cardano wallet instead of the demo wallet Beluga holds.
  for (const col of ['wallet_address TEXT', 'wallet_pkh TEXT', 'wallet_linked_at TEXT']) {
    try {
      db.exec(`ALTER TABLE accounts ADD COLUMN ${col}`);
    } catch {
      /* already there */
    }
  }
  // The buyer's quality claim during the inspection window (see lib/settlement.ts).
  try {
    db.exec('ALTER TABLE agreements ADD COLUMN claim_json TEXT');
  } catch {
    /* already there */
  }
  return db;
}

export const db: DatabaseSync = g.__belugaDb ?? (g.__belugaDb = open());

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
