import "server-only";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const DIR = process.env.BELUGA_DATA ?? join(process.cwd(), "data");
mkdirSync(DIR, { recursive: true });

const g = globalThis as unknown as { __belugaDb?: DatabaseSync };

function open() {
  const db = new DatabaseSync(join(DIR, "beluga.db"));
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
    CREATE TABLE IF NOT EXISTS control (
      container TEXT PRIMARY KEY, json TEXT NOT NULL
    );
  `);
  return db;
}

export const db: DatabaseSync = g.__belugaDb ?? (g.__belugaDb = open());

export function tx<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
