import { Database } from "bun:sqlite";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS cards (
  id                TEXT PRIMARY KEY,
  oracle_id         TEXT NOT NULL,
  name              TEXT NOT NULL,
  set_code          TEXT NOT NULL,
  set_name          TEXT NOT NULL,
  collector_number  TEXT NOT NULL,
  mana_cost         TEXT NOT NULL,
  cmc               REAL NOT NULL,
  type_line         TEXT NOT NULL,
  oracle_text       TEXT NOT NULL,
  colors            TEXT NOT NULL,   -- JSON array
  color_identity    TEXT NOT NULL,   -- JSON array
  rarity            TEXT NOT NULL,
  image_uri         TEXT,
  cached_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cards_oracle ON cards(oracle_id);

CREATE TABLE IF NOT EXISTS collection (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id   TEXT NOT NULL REFERENCES cards(id),
  foil      INTEGER NOT NULL DEFAULT 0,
  quantity  INTEGER NOT NULL,
  UNIQUE(card_id, foil)
);

CREATE TABLE IF NOT EXISTS decks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deck_cards (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  deck_id   INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  card_id   TEXT NOT NULL REFERENCES cards(id),
  quantity  INTEGER NOT NULL,
  UNIQUE(deck_id, card_id)
);
`;

/**
 * Open (or create) the card-library database at `path` and ensure the schema
 * exists. Use ":memory:" for an ephemeral database in tests.
 */
export function createDatabase(path: string): Database {
  const db = new Database(path);
  db.run("PRAGMA foreign_keys = ON");
  db.run("PRAGMA journal_mode = WAL");
  db.exec(SCHEMA);
  return db;
}
