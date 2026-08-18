# MTG Card Library TUI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a tabbed terminal app for tracking a Magic: the Gathering collection (by printing + foil) and building decks, with all card data sourced from the Scryfall API.

**Architecture:** Three layers with a strict dependency direction — **UI (OpenTUI/React) → services/repos → (bun:sqlite | Scryfall client)**. The network client never touches the DB or React; the DB layer never touches the network; React components never call `fetch` or SQL directly. All real logic (rate-limiting, caching, ownership math, deck stats) lives in the lower layers where it is unit-testable with a mocked `fetch` and an in-memory SQLite; the React layer is thin and verified manually.

**Tech Stack:** Bun (runtime, `bun:sqlite`, `bun:test`, native `fetch`), OpenTUI (`@opentui/core`, `@opentui/react`), React 19, TypeScript (strict).

## Global Constraints

- **No new runtime dependencies.** Use only what is installed (`@opentui/core`, `@opentui/react`, `react`) plus Bun built-ins (`bun:sqlite`, `bun:test`). These are never added to `package.json` dependencies.
- **TypeScript strict mode is on**, including `noUncheckedIndexedAccess` — array indexing and `db.query(...).get(...)` yield `T | undefined`/`unknown`; every access must handle the missing case. Map rows through typed helpers rather than casting inline.
- **Scryfall API rules** (from https://scryfall.com/docs/api), enforced only in `src/scryfall/client.ts`:
  - Send `User-Agent: card-library-tui/0.1` and `Accept: application/json` on every request.
  - At least **100ms between requests** (≤10 req/s).
  - Cache fetched cards locally; never re-fetch what is already cached.
- **Tests** are colocated with source as `*.test.ts` and run with `bun test`. Repo/service tests use an in-memory database (`:memory:`); the Scryfall client is tested with an injected mock `fetch`, injected `now()`, and injected `sleep()` so no test depends on wall-clock timing.
- **Commit trailer** on every commit:
  ```
  Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
  ```
- **String colors** for OpenTUI props (e.g. `fg="#8899aa"`); hex strings are accepted by `TextBufferOptions.fg`.

---

## File Structure

```
src/
  index.tsx                    # entry: create DB + client + renderer, render <App/>
  types.ts                     # shared domain types: Card, CollectionEntry, Deck, DeckCard
  db/
    database.ts                # createDatabase(path) → Database, runs migrations
    database.test.ts
    cards.ts                   # card-cache repo: upsertCard, getCard, getPrintingsByOracle
    cards.test.ts
    collection.ts              # collection repo: add/set/remove/list, ownedCountByOracle
    collection.test.ts
    decks.ts                   # deck repo: CRUD + getDeckCards (ownership join)
    decks.test.ts
  scryfall/
    types.ts                   # ScryfallCard, ScryfallList (raw API shapes)
    client.ts                  # ScryfallClient: throttle, headers, error mapping
    client.test.ts
    scryfall.ts                # searchCards, getPrintings, autocomplete, toCard
    scryfall.test.ts
  services/
    cards.ts                   # searchAndCache, getPrintingsAndCache (fetch → cache)
    deck-stats.ts              # computeDeckSummary (pure)
    deck-stats.test.ts
  ui/
    format.ts                  # pure display helpers (ownershipLabel, collectionLine, ...)
    format.test.ts
    App.tsx                    # tab state, global keybindings, layout
    components/
      TabBar.tsx               # top tab header (active tab highlighted)
      StatusBar.tsx            # bottom bar: context keys + error/loading
    views/
      SearchView.tsx           # search input → results → add to collection/deck
      CollectionView.tsx       # grouped list, adjust qty, remove
      DecksView.tsx            # deck list + deck detail (ownership + summary)
```

---

### Task 1: Project setup, domain types, and database schema

**Files:**

- Modify: `package.json` (add `test`/`start` scripts)
- Modify: `.gitignore` (ignore the local DB file)
- Create: `src/types.ts`
- Create: `src/db/database.ts`
- Test: `src/db/database.test.ts`

**Interfaces:**

- Produces:
  - `Card` — `{ id: string; oracleId: string; name: string; setCode: string; setName: string; collectorNumber: string; manaCost: string; cmc: number; typeLine: string; oracleText: string; colors: string[]; colorIdentity: string[]; rarity: string; imageUri: string | null }`
  - `createDatabase(path: string): Database` — opens `bun:sqlite`, enables foreign keys, runs `CREATE TABLE IF NOT EXISTS` migrations for `cards`, `collection`, `decks`, `deck_cards`. Pass `":memory:"` in tests.

- [ ] **Step 1: Add scripts to `package.json`**

Add to the `"scripts"` block (keep the existing `"dev"`):

```json
  "scripts": {
    "dev": "bun run --watch src/index.tsx",
    "start": "bun run src/index.tsx",
    "test": "bun test"
  },
```

- [ ] **Step 2: Ignore the local database file**

Append to `.gitignore`:

```
# Local card library database
card-library.db
card-library.db-*
```

- [ ] **Step 3: Write the domain types**

Create `src/types.ts`:

```ts
/** A single Magic card printing, as stored in our cache and used across the app. */
export interface Card {
  /** Scryfall card id (unique per printing). */
  id: string;
  /** Stable identity shared across all printings of the same card. */
  oracleId: string;
  name: string;
  /** Set code, lowercase as Scryfall returns it (e.g. "2xm"). */
  setCode: string;
  setName: string;
  collectorNumber: string;
  /** e.g. "{1}{R}". Empty string for lands/cards without a cost. */
  manaCost: string;
  /** Converted mana cost / mana value. */
  cmc: number;
  typeLine: string;
  oracleText: string;
  /** Colors of the card face, e.g. ["R"]. */
  colors: string[];
  /** Color identity (used for deck color breakdown), e.g. ["R", "G"]. */
  colorIdentity: string[];
  rarity: string;
  /** Normal-size image URL, or null if unavailable. */
  imageUri: string | null;
}

/** One row of the collection: a specific printing, foil or not, with a quantity. */
export interface CollectionEntry {
  cardId: string;
  foil: boolean;
  quantity: number;
  card: Card;
}

export interface Deck {
  id: number;
  name: string;
  createdAt: number;
}

/** A card in a deck, annotated with how many the user owns (across all printings). */
export interface DeckCard {
  cardId: string;
  quantity: number;
  ownedQuantity: number;
  card: Card;
}
```

- [ ] **Step 4: Write the failing test for the schema**

Create `src/db/database.test.ts`:

```ts
import { test, expect } from "bun:test";
import { createDatabase } from "./database.ts";

test("createDatabase creates all four tables", () => {
  const db = createDatabase(":memory:");
  const rows = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  const names = rows.map((r) => r.name);
  expect(names).toContain("cards");
  expect(names).toContain("collection");
  expect(names).toContain("decks");
  expect(names).toContain("deck_cards");
  db.close();
});

test("collection enforces one row per (card_id, foil)", () => {
  const db = createDatabase(":memory:");
  db.run(
    "INSERT INTO cards (id, oracle_id, name, set_code, set_name, collector_number, mana_cost, cmc, type_line, oracle_text, colors, color_identity, rarity, image_uri, cached_at) VALUES ('a','o','X','set','Set','1','',0,'','','[]','[]','common',NULL,0)",
  );
  db.run("INSERT INTO collection (card_id, foil, quantity) VALUES ('a', 0, 1)");
  expect(() =>
    db.run(
      "INSERT INTO collection (card_id, foil, quantity) VALUES ('a', 0, 1)",
    ),
  ).toThrow();
  db.close();
});
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `bun test src/db/database.test.ts`
Expected: FAIL — cannot resolve `./database.ts` (module does not exist yet).

- [ ] **Step 6: Write the database module**

Create `src/db/database.ts`:

```ts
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
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `bun test src/db/database.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 8: Commit**

```bash
git add package.json .gitignore src/types.ts src/db/database.ts src/db/database.test.ts
git commit -m "Add domain types and SQLite schema"
```

---

### Task 2: Card cache repository

**Files:**

- Create: `src/db/cards.ts`
- Test: `src/db/cards.test.ts`

**Interfaces:**

- Consumes: `createDatabase` (Task 1), `Card` (Task 1).
- Produces:
  - `upsertCard(db: Database, card: Card): void` — insert or replace a printing in the cache.
  - `getCard(db: Database, id: string): Card | null`
  - `getPrintingsByOracle(db: Database, oracleId: string): Card[]`

- [ ] **Step 1: Write the failing test**

Create `src/db/cards.test.ts`:

```ts
import { test, expect } from "bun:test";
import { createDatabase } from "./database.ts";
import { upsertCard, getCard, getPrintingsByOracle } from "./cards.ts";
import type { Card } from "../types.ts";

function sampleCard(overrides: Partial<Card> = {}): Card {
  return {
    id: "id-1",
    oracleId: "oracle-bolt",
    name: "Lightning Bolt",
    setCode: "2xm",
    setName: "Double Masters",
    collectorNumber: "129",
    manaCost: "{R}",
    cmc: 1,
    typeLine: "Instant",
    oracleText: "Lightning Bolt deals 3 damage to any target.",
    colors: ["R"],
    colorIdentity: ["R"],
    rarity: "uncommon",
    imageUri: "http://img/bolt.png",
    ...overrides,
  };
}

test("upsertCard then getCard round-trips including array fields", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, sampleCard());
  const got = getCard(db, "id-1");
  expect(got).not.toBeNull();
  expect(got!.name).toBe("Lightning Bolt");
  expect(got!.colors).toEqual(["R"]);
  expect(got!.cmc).toBe(1);
  expect(got!.imageUri).toBe("http://img/bolt.png");
});

test("upsertCard on same id updates rather than duplicating", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, sampleCard());
  upsertCard(db, sampleCard({ name: "Lightning Bolt (updated)" }));
  expect(getCard(db, "id-1")!.name).toBe("Lightning Bolt (updated)");
});

test("getPrintingsByOracle returns all printings sharing an oracle id", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, sampleCard({ id: "id-1", setCode: "2xm" }));
  upsertCard(db, sampleCard({ id: "id-2", setCode: "m10" }));
  upsertCard(
    db,
    sampleCard({ id: "id-3", oracleId: "other", name: "Counterspell" }),
  );
  const prints = getPrintingsByOracle(db, "oracle-bolt");
  expect(prints.map((c) => c.id).sort()).toEqual(["id-1", "id-2"]);
});

test("getCard returns null for an unknown id", () => {
  const db = createDatabase(":memory:");
  expect(getCard(db, "nope")).toBeNull();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/db/cards.test.ts`
Expected: FAIL — cannot resolve `./cards.ts`.

- [ ] **Step 3: Write the card repository**

Create `src/db/cards.ts`:

```ts
import type { Database } from "bun:sqlite";
import type { Card } from "../types.ts";

/** Shape of a row from the `cards` table. */
interface CardRow {
  id: string;
  oracle_id: string;
  name: string;
  set_code: string;
  set_name: string;
  collector_number: string;
  mana_cost: string;
  cmc: number;
  type_line: string;
  oracle_text: string;
  colors: string;
  color_identity: string;
  rarity: string;
  image_uri: string | null;
}

function rowToCard(row: CardRow): Card {
  return {
    id: row.id,
    oracleId: row.oracle_id,
    name: row.name,
    setCode: row.set_code,
    setName: row.set_name,
    collectorNumber: row.collector_number,
    manaCost: row.mana_cost,
    cmc: row.cmc,
    typeLine: row.type_line,
    oracleText: row.oracle_text,
    colors: JSON.parse(row.colors) as string[],
    colorIdentity: JSON.parse(row.color_identity) as string[],
    rarity: row.rarity,
    imageUri: row.image_uri,
  };
}

export function upsertCard(db: Database, card: Card): void {
  db.query(
    `INSERT INTO cards
       (id, oracle_id, name, set_code, set_name, collector_number, mana_cost,
        cmc, type_line, oracle_text, colors, color_identity, rarity, image_uri, cached_at)
     VALUES
       ($id, $oracle_id, $name, $set_code, $set_name, $collector_number, $mana_cost,
        $cmc, $type_line, $oracle_text, $colors, $color_identity, $rarity, $image_uri, $cached_at)
     ON CONFLICT(id) DO UPDATE SET
       oracle_id = excluded.oracle_id,
       name = excluded.name,
       set_code = excluded.set_code,
       set_name = excluded.set_name,
       collector_number = excluded.collector_number,
       mana_cost = excluded.mana_cost,
       cmc = excluded.cmc,
       type_line = excluded.type_line,
       oracle_text = excluded.oracle_text,
       colors = excluded.colors,
       color_identity = excluded.color_identity,
       rarity = excluded.rarity,
       image_uri = excluded.image_uri,
       cached_at = excluded.cached_at`,
  ).run({
    $id: card.id,
    $oracle_id: card.oracleId,
    $name: card.name,
    $set_code: card.setCode,
    $set_name: card.setName,
    $collector_number: card.collectorNumber,
    $mana_cost: card.manaCost,
    $cmc: card.cmc,
    $type_line: card.typeLine,
    $oracle_text: card.oracleText,
    $colors: JSON.stringify(card.colors),
    $color_identity: JSON.stringify(card.colorIdentity),
    $rarity: card.rarity,
    $image_uri: card.imageUri,
    $cached_at: Date.now(),
  });
}

export function getCard(db: Database, id: string): Card | null {
  const row = db
    .query("SELECT * FROM cards WHERE id = ?")
    .get(id) as CardRow | null;
  return row ? rowToCard(row) : null;
}

export function getPrintingsByOracle(db: Database, oracleId: string): Card[] {
  const rows = db
    .query("SELECT * FROM cards WHERE oracle_id = ? ORDER BY set_code")
    .all(oracleId) as CardRow[];
  return rows.map(rowToCard);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/db/cards.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/db/cards.ts src/db/cards.test.ts
git commit -m "Add card cache repository"
```

---

### Task 3: Collection repository

**Files:**

- Create: `src/db/collection.ts`
- Test: `src/db/collection.test.ts`

**Interfaces:**

- Consumes: `createDatabase` (Task 1), `upsertCard` (Task 2), `Card`/`CollectionEntry` (Task 1).
- Produces:
  - `addToCollection(db, cardId: string, foil: boolean, quantity: number): void` — increments if the (card, foil) already exists.
  - `setCollectionQuantity(db, cardId: string, foil: boolean, quantity: number): void` — sets an absolute quantity; removes the row if `quantity <= 0`.
  - `removeFromCollection(db, cardId: string, foil: boolean): void`
  - `listCollection(db): CollectionEntry[]` — sorted by card name.
  - `ownedCountByOracle(db, oracleId: string): number` — total copies across all printings and foil states.

- [ ] **Step 1: Write the failing test**

Create `src/db/collection.test.ts`:

```ts
import { test, expect } from "bun:test";
import { createDatabase } from "./database.ts";
import { upsertCard } from "./cards.ts";
import {
  addToCollection,
  setCollectionQuantity,
  removeFromCollection,
  listCollection,
  ownedCountByOracle,
} from "./collection.ts";
import type { Card } from "../types.ts";

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    oracleId: "oracle-bolt",
    name: "Lightning Bolt",
    setCode: "2xm",
    setName: "Double Masters",
    collectorNumber: "129",
    manaCost: "{R}",
    cmc: 1,
    typeLine: "Instant",
    oracleText: "",
    colors: ["R"],
    colorIdentity: ["R"],
    rarity: "uncommon",
    imageUri: null,
    ...overrides,
  };
}

test("addToCollection accumulates quantity for the same printing+foil", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  addToCollection(db, "id-1", false, 2);
  addToCollection(db, "id-1", false, 1);
  const entries = listCollection(db);
  expect(entries).toHaveLength(1);
  expect(entries[0]!.quantity).toBe(3);
  expect(entries[0]!.foil).toBe(false);
});

test("foil and non-foil of the same printing are separate rows", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  addToCollection(db, "id-1", false, 2);
  addToCollection(db, "id-1", true, 1);
  expect(listCollection(db)).toHaveLength(2);
});

test("setCollectionQuantity sets an absolute value and removes at zero", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  addToCollection(db, "id-1", false, 5);
  setCollectionQuantity(db, "id-1", false, 2);
  expect(listCollection(db)[0]!.quantity).toBe(2);
  setCollectionQuantity(db, "id-1", false, 0);
  expect(listCollection(db)).toHaveLength(0);
});

test("removeFromCollection deletes the row", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  addToCollection(db, "id-1", false, 1);
  removeFromCollection(db, "id-1", false);
  expect(listCollection(db)).toHaveLength(0);
});

test("ownedCountByOracle sums across printings and foils", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1", { setCode: "2xm" }));
  upsertCard(db, card("id-2", { setCode: "m10" }));
  upsertCard(db, card("id-3", { oracleId: "other", name: "Counterspell" }));
  addToCollection(db, "id-1", false, 2);
  addToCollection(db, "id-1", true, 1);
  addToCollection(db, "id-2", false, 3);
  addToCollection(db, "id-3", false, 4);
  expect(ownedCountByOracle(db, "oracle-bolt")).toBe(6);
  expect(ownedCountByOracle(db, "unknown")).toBe(0);
});

test("listCollection joins the card and sorts by name", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1", { name: "Zwei" }));
  upsertCard(db, card("id-2", { oracleId: "o2", name: "Alpha" }));
  addToCollection(db, "id-1", false, 1);
  addToCollection(db, "id-2", false, 1);
  const names = listCollection(db).map((e) => e.card.name);
  expect(names).toEqual(["Alpha", "Zwei"]);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/db/collection.test.ts`
Expected: FAIL — cannot resolve `./collection.ts`.

- [ ] **Step 3: Write the collection repository**

Create `src/db/collection.ts`:

```ts
import type { Database } from "bun:sqlite";
import type { Card, CollectionEntry } from "../types.ts";

interface CollectionJoinRow {
  card_id: string;
  foil: number;
  quantity: number;
  // joined card columns (prefixed to avoid clashes handled via aliases below)
  c_id: string;
  c_oracle_id: string;
  c_name: string;
  c_set_code: string;
  c_set_name: string;
  c_collector_number: string;
  c_mana_cost: string;
  c_cmc: number;
  c_type_line: string;
  c_oracle_text: string;
  c_colors: string;
  c_color_identity: string;
  c_rarity: string;
  c_image_uri: string | null;
}

function joinRowToCard(row: CollectionJoinRow): Card {
  return {
    id: row.c_id,
    oracleId: row.c_oracle_id,
    name: row.c_name,
    setCode: row.c_set_code,
    setName: row.c_set_name,
    collectorNumber: row.c_collector_number,
    manaCost: row.c_mana_cost,
    cmc: row.c_cmc,
    typeLine: row.c_type_line,
    oracleText: row.c_oracle_text,
    colors: JSON.parse(row.c_colors) as string[],
    colorIdentity: JSON.parse(row.c_color_identity) as string[],
    rarity: row.c_rarity,
    imageUri: row.c_image_uri,
  };
}

export function addToCollection(
  db: Database,
  cardId: string,
  foil: boolean,
  quantity: number,
): void {
  db.query(
    `INSERT INTO collection (card_id, foil, quantity)
     VALUES ($card_id, $foil, $quantity)
     ON CONFLICT(card_id, foil)
       DO UPDATE SET quantity = quantity + excluded.quantity`,
  ).run({ $card_id: cardId, $foil: foil ? 1 : 0, $quantity: quantity });
}

export function setCollectionQuantity(
  db: Database,
  cardId: string,
  foil: boolean,
  quantity: number,
): void {
  if (quantity <= 0) {
    removeFromCollection(db, cardId, foil);
    return;
  }
  db.query(
    `INSERT INTO collection (card_id, foil, quantity)
     VALUES ($card_id, $foil, $quantity)
     ON CONFLICT(card_id, foil) DO UPDATE SET quantity = excluded.quantity`,
  ).run({ $card_id: cardId, $foil: foil ? 1 : 0, $quantity: quantity });
}

export function removeFromCollection(
  db: Database,
  cardId: string,
  foil: boolean,
): void {
  db.query("DELETE FROM collection WHERE card_id = ? AND foil = ?").run(
    cardId,
    foil ? 1 : 0,
  );
}

export function listCollection(db: Database): CollectionEntry[] {
  const rows = db
    .query(
      `SELECT col.card_id, col.foil, col.quantity,
              k.id AS c_id, k.oracle_id AS c_oracle_id, k.name AS c_name,
              k.set_code AS c_set_code, k.set_name AS c_set_name,
              k.collector_number AS c_collector_number, k.mana_cost AS c_mana_cost,
              k.cmc AS c_cmc, k.type_line AS c_type_line, k.oracle_text AS c_oracle_text,
              k.colors AS c_colors, k.color_identity AS c_color_identity,
              k.rarity AS c_rarity, k.image_uri AS c_image_uri
       FROM collection col
       JOIN cards k ON k.id = col.card_id
       ORDER BY k.name, k.set_code, col.foil`,
    )
    .all() as CollectionJoinRow[];
  return rows.map((row) => ({
    cardId: row.card_id,
    foil: row.foil === 1,
    quantity: row.quantity,
    card: joinRowToCard(row),
  }));
}

export function ownedCountByOracle(db: Database, oracleId: string): number {
  const row = db
    .query(
      `SELECT COALESCE(SUM(col.quantity), 0) AS total
       FROM collection col
       JOIN cards k ON k.id = col.card_id
       WHERE k.oracle_id = ?`,
    )
    .get(oracleId) as { total: number };
  return row.total;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/db/collection.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/db/collection.ts src/db/collection.test.ts
git commit -m "Add collection repository"
```

---

### Task 4: Decks repository (with ownership join)

**Files:**

- Create: `src/db/decks.ts`
- Test: `src/db/decks.test.ts`

**Interfaces:**

- Consumes: `createDatabase` (Task 1), `upsertCard` (Task 2), `addToCollection` (Task 3), `Card`/`Deck`/`DeckCard` (Task 1).
- Produces:
  - `createDeck(db, name: string): Deck`
  - `listDecks(db): Deck[]`
  - `deleteDeck(db, deckId: number): void`
  - `addCardToDeck(db, deckId: number, cardId: string, quantity: number): void` — increments if present.
  - `setDeckCardQuantity(db, deckId: number, cardId: string, quantity: number): void` — absolute; removes at `<= 0`.
  - `getDeckCards(db, deckId: number): DeckCard[]` — each annotated with `ownedQuantity` (sum across all printings sharing the card's `oracle_id`).

- [ ] **Step 1: Write the failing test**

Create `src/db/decks.test.ts`:

```ts
import { test, expect } from "bun:test";
import { createDatabase } from "./database.ts";
import { upsertCard } from "./cards.ts";
import { addToCollection } from "./collection.ts";
import {
  createDeck,
  listDecks,
  deleteDeck,
  addCardToDeck,
  setDeckCardQuantity,
  getDeckCards,
} from "./decks.ts";
import type { Card } from "../types.ts";

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    oracleId: "oracle-bolt",
    name: "Lightning Bolt",
    setCode: "2xm",
    setName: "Double Masters",
    collectorNumber: "129",
    manaCost: "{R}",
    cmc: 1,
    typeLine: "Instant",
    oracleText: "",
    colors: ["R"],
    colorIdentity: ["R"],
    rarity: "uncommon",
    imageUri: null,
    ...overrides,
  };
}

test("createDeck and listDecks", () => {
  const db = createDatabase(":memory:");
  const deck = createDeck(db, "Burn");
  expect(deck.id).toBeGreaterThan(0);
  expect(deck.name).toBe("Burn");
  expect(listDecks(db).map((d) => d.name)).toEqual(["Burn"]);
});

test("addCardToDeck accumulates and getDeckCards joins the card", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  const deck = createDeck(db, "Burn");
  addCardToDeck(db, deck.id, "id-1", 2);
  addCardToDeck(db, deck.id, "id-1", 2);
  const cards = getDeckCards(db, deck.id);
  expect(cards).toHaveLength(1);
  expect(cards[0]!.quantity).toBe(4);
  expect(cards[0]!.card.name).toBe("Lightning Bolt");
});

test("ownedQuantity reflects any printing of the same oracle id", () => {
  const db = createDatabase(":memory:");
  // Deck uses the 2xm printing; collection owns the m10 printing.
  upsertCard(db, card("deck-print", { setCode: "2xm" }));
  upsertCard(db, card("owned-print", { setCode: "m10" }));
  addToCollection(db, "owned-print", false, 3);
  const deck = createDeck(db, "Burn");
  addCardToDeck(db, deck.id, "deck-print", 4);
  const cards = getDeckCards(db, deck.id);
  expect(cards[0]!.quantity).toBe(4);
  expect(cards[0]!.ownedQuantity).toBe(3);
});

test("setDeckCardQuantity sets absolute and removes at zero", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  const deck = createDeck(db, "Burn");
  addCardToDeck(db, deck.id, "id-1", 4);
  setDeckCardQuantity(db, deck.id, "id-1", 1);
  expect(getDeckCards(db, deck.id)[0]!.quantity).toBe(1);
  setDeckCardQuantity(db, deck.id, "id-1", 0);
  expect(getDeckCards(db, deck.id)).toHaveLength(0);
});

test("deleteDeck removes the deck and its cards", () => {
  const db = createDatabase(":memory:");
  upsertCard(db, card("id-1"));
  const deck = createDeck(db, "Burn");
  addCardToDeck(db, deck.id, "id-1", 4);
  deleteDeck(db, deck.id);
  expect(listDecks(db)).toHaveLength(0);
  expect(getDeckCards(db, deck.id)).toHaveLength(0);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/db/decks.test.ts`
Expected: FAIL — cannot resolve `./decks.ts`.

- [ ] **Step 3: Write the decks repository**

Create `src/db/decks.ts`:

```ts
import type { Database } from "bun:sqlite";
import type { Card, Deck, DeckCard } from "../types.ts";

interface DeckRow {
  id: number;
  name: string;
  created_at: number;
}

interface DeckCardJoinRow {
  card_id: string;
  quantity: number;
  owned_quantity: number;
  c_id: string;
  c_oracle_id: string;
  c_name: string;
  c_set_code: string;
  c_set_name: string;
  c_collector_number: string;
  c_mana_cost: string;
  c_cmc: number;
  c_type_line: string;
  c_oracle_text: string;
  c_colors: string;
  c_color_identity: string;
  c_rarity: string;
  c_image_uri: string | null;
}

function joinRowToCard(row: DeckCardJoinRow): Card {
  return {
    id: row.c_id,
    oracleId: row.c_oracle_id,
    name: row.c_name,
    setCode: row.c_set_code,
    setName: row.c_set_name,
    collectorNumber: row.c_collector_number,
    manaCost: row.c_mana_cost,
    cmc: row.c_cmc,
    typeLine: row.c_type_line,
    oracleText: row.c_oracle_text,
    colors: JSON.parse(row.c_colors) as string[],
    colorIdentity: JSON.parse(row.c_color_identity) as string[],
    rarity: row.c_rarity,
    imageUri: row.c_image_uri,
  };
}

export function createDeck(db: Database, name: string): Deck {
  const createdAt = Date.now();
  const result = db
    .query("INSERT INTO decks (name, created_at) VALUES (?, ?)")
    .run(name, createdAt);
  return { id: Number(result.lastInsertRowid), name, createdAt };
}

export function listDecks(db: Database): Deck[] {
  const rows = db
    .query(
      "SELECT id, name, created_at FROM decks ORDER BY created_at DESC, name",
    )
    .all() as DeckRow[];
  return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at }));
}

export function deleteDeck(db: Database, deckId: number): void {
  db.query("DELETE FROM decks WHERE id = ?").run(deckId);
}

export function addCardToDeck(
  db: Database,
  deckId: number,
  cardId: string,
  quantity: number,
): void {
  db.query(
    `INSERT INTO deck_cards (deck_id, card_id, quantity)
     VALUES ($deck_id, $card_id, $quantity)
     ON CONFLICT(deck_id, card_id)
       DO UPDATE SET quantity = quantity + excluded.quantity`,
  ).run({ $deck_id: deckId, $card_id: cardId, $quantity: quantity });
}

export function setDeckCardQuantity(
  db: Database,
  deckId: number,
  cardId: string,
  quantity: number,
): void {
  if (quantity <= 0) {
    db.query("DELETE FROM deck_cards WHERE deck_id = ? AND card_id = ?").run(
      deckId,
      cardId,
    );
    return;
  }
  db.query(
    `INSERT INTO deck_cards (deck_id, card_id, quantity)
     VALUES ($deck_id, $card_id, $quantity)
     ON CONFLICT(deck_id, card_id) DO UPDATE SET quantity = excluded.quantity`,
  ).run({ $deck_id: deckId, $card_id: cardId, $quantity: quantity });
}

export function getDeckCards(db: Database, deckId: number): DeckCard[] {
  const rows = db
    .query(
      `SELECT dc.card_id, dc.quantity,
              (SELECT COALESCE(SUM(col.quantity), 0)
                 FROM collection col
                 JOIN cards ck ON ck.id = col.card_id
                 WHERE ck.oracle_id = k.oracle_id) AS owned_quantity,
              k.id AS c_id, k.oracle_id AS c_oracle_id, k.name AS c_name,
              k.set_code AS c_set_code, k.set_name AS c_set_name,
              k.collector_number AS c_collector_number, k.mana_cost AS c_mana_cost,
              k.cmc AS c_cmc, k.type_line AS c_type_line, k.oracle_text AS c_oracle_text,
              k.colors AS c_colors, k.color_identity AS c_color_identity,
              k.rarity AS c_rarity, k.image_uri AS c_image_uri
       FROM deck_cards dc
       JOIN cards k ON k.id = dc.card_id
       WHERE dc.deck_id = ?
       ORDER BY k.cmc, k.name`,
    )
    .all(deckId) as DeckCardJoinRow[];
  return rows.map((row) => ({
    cardId: row.card_id,
    quantity: row.quantity,
    ownedQuantity: row.owned_quantity,
    card: joinRowToCard(row),
  }));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/db/decks.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/db/decks.ts src/db/decks.test.ts
git commit -m "Add decks repository with ownership join"
```

---

### Task 5: Scryfall HTTP client (throttle, headers, error mapping)

**Files:**

- Create: `src/scryfall/types.ts`
- Create: `src/scryfall/client.ts`
- Test: `src/scryfall/client.test.ts`

**Interfaces:**

- Produces:
  - `ScryfallCard`, `ScryfallList<T>` (raw API shapes) in `types.ts`.
  - `class ScryfallError extends Error { status?: number }`
  - `class NotFoundError extends ScryfallError`
  - `class RateLimitedError extends ScryfallError`
  - `class ScryfallClient` with constructor options
    `{ fetch?, baseUrl?, userAgent?, minIntervalMs?, now?, sleep?, maxRetries? }`
    and method `request<T>(path: string): Promise<T>`.
  - Defaults: `baseUrl = "https://api.scryfall.com"`, `userAgent = "card-library-tui/0.1"`, `minIntervalMs = 100`, `maxRetries = 1`, `now = () => Date.now()`, `sleep = (ms) => new Promise((r) => setTimeout(r, ms))`.

- [ ] **Step 1: Write the raw API types**

Create `src/scryfall/types.ts`:

```ts
/** Subset of Scryfall's card object we consume. */
export interface ScryfallCard {
  id: string;
  oracle_id?: string;
  name: string;
  set: string;
  set_name: string;
  collector_number: string;
  mana_cost?: string;
  cmc?: number;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  color_identity?: string[];
  rarity: string;
  image_uris?: { small?: string; normal?: string };
  card_faces?: Array<{
    oracle_id?: string;
    mana_cost?: string;
    type_line?: string;
    oracle_text?: string;
    colors?: string[];
    image_uris?: { small?: string; normal?: string };
  }>;
}

/** Scryfall's paginated list object. */
export interface ScryfallList<T> {
  object: "list";
  data: T[];
  has_more: boolean;
  next_page?: string;
  total_cards?: number;
}
```

- [ ] **Step 2: Write the failing test**

Create `src/scryfall/client.test.ts`:

```ts
import { test, expect, mock } from "bun:test";
import {
  ScryfallClient,
  NotFoundError,
  RateLimitedError,
  ScryfallError,
} from "./client.ts";

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function makeClient(
  fetchFn: typeof fetch,
  extra: Record<string, unknown> = {},
) {
  let clock = 1000;
  const sleeps: number[] = [];
  const client = new ScryfallClient({
    fetch: fetchFn,
    now: () => clock,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      clock += ms;
    },
    minIntervalMs: 100,
    ...extra,
  });
  return { client, sleeps, advance: (ms: number) => (clock += ms) };
}

test("sends required User-Agent and Accept headers", async () => {
  const fetchFn = mock(async () => okResponse({ ok: true }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/cards/named?exact=x");
  const init = fetchFn.mock.calls[0]![1] as RequestInit;
  const headers = init.headers as Record<string, string>;
  expect(headers["User-Agent"]).toBe("card-library-tui/0.1");
  expect(headers["Accept"]).toBe("application/json");
});

test("prepends the base URL", async () => {
  const fetchFn = mock(async () => okResponse({ ok: true }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/cards/search?q=bolt");
  expect(fetchFn.mock.calls[0]![0]).toBe(
    "https://api.scryfall.com/cards/search?q=bolt",
  );
});

test("throttles: the second back-to-back request waits minIntervalMs", async () => {
  const fetchFn = mock(async () => okResponse({ ok: true }));
  const { client, sleeps } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/a");
  await client.request("/b");
  expect(sleeps).toEqual([100]);
});

test("maps 404 to NotFoundError", async () => {
  const fetchFn = mock(async () => new Response("{}", { status: 404 }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await expect(client.request("/missing")).rejects.toBeInstanceOf(
    NotFoundError,
  );
});

test("retries once on 429 then throws RateLimitedError", async () => {
  const fetchFn = mock(async () => new Response("{}", { status: 429 }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await expect(client.request("/busy")).rejects.toBeInstanceOf(
    RateLimitedError,
  );
  expect(fetchFn.mock.calls.length).toBe(2); // original + one retry
});

test("maps other non-2xx to ScryfallError with status", async () => {
  const fetchFn = mock(async () => new Response("{}", { status: 500 }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  const err = (await client.request("/boom").catch((e) => e)) as ScryfallError;
  expect(err).toBeInstanceOf(ScryfallError);
  expect(err.status).toBe(500);
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `bun test src/scryfall/client.test.ts`
Expected: FAIL — cannot resolve `./client.ts`.

- [ ] **Step 4: Write the client**

Create `src/scryfall/client.ts`:

```ts
export class ScryfallError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ScryfallError";
    this.status = status;
  }
}

export class NotFoundError extends ScryfallError {
  constructor(message = "Card not found") {
    super(message, 404);
    this.name = "NotFoundError";
  }
}

export class RateLimitedError extends ScryfallError {
  constructor(message = "Rate limited by Scryfall") {
    super(message, 429);
    this.name = "RateLimitedError";
  }
}

export interface ScryfallClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  userAgent?: string;
  minIntervalMs?: number;
  maxRetries?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Minimal Scryfall HTTP client. Enforces the API's rules in one place:
 * required headers, a minimum interval between requests, and typed errors.
 * All timing/IO is injectable so it can be unit-tested deterministically.
 */
export class ScryfallClient {
  private readonly fetchFn: typeof fetch;
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  /** Timestamp of the last request; -Infinity so the first request never waits. */
  private lastRequestAt = Number.NEGATIVE_INFINITY;
  /** Serializes requests so throttling holds even under concurrent callers. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: ScryfallClientOptions = {}) {
    this.fetchFn = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? "https://api.scryfall.com";
    this.userAgent = options.userAgent ?? "card-library-tui/0.1";
    this.minIntervalMs = options.minIntervalMs ?? 100;
    this.maxRetries = options.maxRetries ?? 1;
    this.now = options.now ?? (() => Date.now());
    this.sleep =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async request<T>(path: string): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = this.minIntervalMs - (this.now() - this.lastRequestAt);
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = this.now();
      return this.doRequest<T>(path, 0);
    });
    // Keep the queue chain alive even if this request rejects.
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async doRequest<T>(path: string, attempt: number): Promise<T> {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      headers: { "User-Agent": this.userAgent, Accept: "application/json" },
    });

    if (res.status === 404) throw new NotFoundError();
    if (res.status === 429) {
      if (attempt < this.maxRetries) {
        await this.sleep(this.minIntervalMs);
        return this.doRequest<T>(path, attempt + 1);
      }
      throw new RateLimitedError();
    }
    if (!res.ok)
      throw new ScryfallError(
        `Scryfall request failed (${res.status})`,
        res.status,
      );

    return (await res.json()) as T;
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `bun test src/scryfall/client.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add src/scryfall/types.ts src/scryfall/client.ts src/scryfall/client.test.ts
git commit -m "Add throttled Scryfall HTTP client"
```

---

### Task 6: Scryfall endpoints and card mapping

**Files:**

- Create: `src/scryfall/scryfall.ts`
- Test: `src/scryfall/scryfall.test.ts`

**Interfaces:**

- Consumes: `ScryfallClient`, `NotFoundError`, `ScryfallCard`, `ScryfallList` (Task 5); `Card` (Task 1).
- Produces:
  - `toCard(raw: ScryfallCard): Card` — maps a raw card to the domain type, falling back to `card_faces[0]` for double-faced cards.
  - `searchCards(client: ScryfallClient, query: string): Promise<Card[]>` — `GET /cards/search?q=<query>&unique=cards`; returns `[]` when Scryfall 404s (no matches).
  - `getPrintings(client: ScryfallClient, name: string): Promise<Card[]>` — `GET /cards/search?q=!"<name>"&unique=prints&order=released`; `[]` on 404.
  - `autocomplete(client: ScryfallClient, q: string): Promise<string[]>` — `GET /cards/autocomplete?q=<q>`.

- [ ] **Step 1: Write the failing test**

Create `src/scryfall/scryfall.test.ts`:

```ts
import { test, expect, mock } from "bun:test";
import { ScryfallClient } from "./client.ts";
import { toCard, searchCards, getPrintings, autocomplete } from "./scryfall.ts";
import type { ScryfallCard } from "./types.ts";

function rawBolt(overrides: Partial<ScryfallCard> = {}): ScryfallCard {
  return {
    id: "id-1",
    oracle_id: "oracle-bolt",
    name: "Lightning Bolt",
    set: "2xm",
    set_name: "Double Masters",
    collector_number: "129",
    mana_cost: "{R}",
    cmc: 1,
    type_line: "Instant",
    oracle_text: "Deal 3 damage.",
    colors: ["R"],
    color_identity: ["R"],
    rarity: "uncommon",
    image_uris: { normal: "http://img/bolt.png" },
    ...overrides,
  };
}

/** Build a client whose fetch returns `body` for any request. */
function clientReturning(status: number, body: unknown): ScryfallClient {
  const fetchFn = mock(
    async () => new Response(JSON.stringify(body), { status }),
  );
  return new ScryfallClient({
    fetch: fetchFn as unknown as typeof fetch,
    sleep: async () => {},
  });
}

test("toCard maps snake_case fields and defaults missing ones", () => {
  const card = toCard(
    rawBolt({ mana_cost: undefined, cmc: undefined, colors: undefined }),
  );
  expect(card.id).toBe("id-1");
  expect(card.oracleId).toBe("oracle-bolt");
  expect(card.setCode).toBe("2xm");
  expect(card.manaCost).toBe("");
  expect(card.cmc).toBe(0);
  expect(card.colors).toEqual([]);
  expect(card.imageUri).toBe("http://img/bolt.png");
});

test("toCard falls back to the first card face for double-faced cards", () => {
  const raw: ScryfallCard = {
    id: "dfc",
    name: "Two // Faces",
    set: "abc",
    set_name: "ABC",
    collector_number: "1",
    rarity: "rare",
    card_faces: [
      {
        oracle_id: "oracle-dfc",
        mana_cost: "{1}{U}",
        type_line: "Creature",
        oracle_text: "front",
        colors: ["U"],
        image_uris: { normal: "http://img/front.png" },
      },
    ],
  };
  const card = toCard(raw);
  expect(card.oracleId).toBe("oracle-dfc");
  expect(card.manaCost).toBe("{1}{U}");
  expect(card.imageUri).toBe("http://img/front.png");
});

test("searchCards returns mapped cards", async () => {
  const client = clientReturning(200, {
    object: "list",
    data: [rawBolt(), rawBolt({ id: "id-2", set: "m10" })],
    has_more: false,
  });
  const cards = await searchCards(client, "lightning bolt");
  expect(cards.map((c) => c.id)).toEqual(["id-1", "id-2"]);
});

test("searchCards returns [] when Scryfall responds 404 (no matches)", async () => {
  const client = clientReturning(404, { object: "error" });
  expect(await searchCards(client, "zzzznope")).toEqual([]);
});

test("getPrintings queries by exact name with unique=prints", async () => {
  const fetchFn = mock(
    async () =>
      new Response(
        JSON.stringify({ object: "list", data: [rawBolt()], has_more: false }),
        {
          status: 200,
        },
      ),
  );
  const client = new ScryfallClient({
    fetch: fetchFn as unknown as typeof fetch,
    sleep: async () => {},
  });
  await getPrintings(client, "Lightning Bolt");
  const url = fetchFn.mock.calls[0]![0] as string;
  expect(url).toContain("/cards/search?q=");
  expect(url).toContain("unique=prints");
  expect(decodeURIComponent(url)).toContain('!"Lightning Bolt"');
});

test("autocomplete returns the data array", async () => {
  const client = clientReturning(200, {
    object: "catalog",
    data: ["Bolt", "Bolt Bend"],
  });
  expect(await autocomplete(client, "bolt")).toEqual(["Bolt", "Bolt Bend"]);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/scryfall/scryfall.test.ts`
Expected: FAIL — cannot resolve `./scryfall.ts`.

- [ ] **Step 3: Write the endpoints module**

Create `src/scryfall/scryfall.ts`:

```ts
import type { Card } from "../types.ts";
import { NotFoundError, ScryfallClient } from "./client.ts";
import type { ScryfallCard, ScryfallList } from "./types.ts";

export function toCard(raw: ScryfallCard): Card {
  const face = raw.card_faces?.[0];
  return {
    id: raw.id,
    oracleId: raw.oracle_id ?? face?.oracle_id ?? raw.id,
    name: raw.name,
    setCode: raw.set,
    setName: raw.set_name,
    collectorNumber: raw.collector_number,
    manaCost: raw.mana_cost ?? face?.mana_cost ?? "",
    cmc: raw.cmc ?? 0,
    typeLine: raw.type_line ?? face?.type_line ?? "",
    oracleText: raw.oracle_text ?? face?.oracle_text ?? "",
    colors: raw.colors ?? face?.colors ?? [],
    colorIdentity: raw.color_identity ?? [],
    rarity: raw.rarity,
    imageUri: raw.image_uris?.normal ?? face?.image_uris?.normal ?? null,
  };
}

export async function searchCards(
  client: ScryfallClient,
  query: string,
): Promise<Card[]> {
  try {
    const list = await client.request<ScryfallList<ScryfallCard>>(
      `/cards/search?q=${encodeURIComponent(query)}&unique=cards`,
    );
    return list.data.map(toCard);
  } catch (err) {
    if (err instanceof NotFoundError) return [];
    throw err;
  }
}

export async function getPrintings(
  client: ScryfallClient,
  name: string,
): Promise<Card[]> {
  try {
    const list = await client.request<ScryfallList<ScryfallCard>>(
      `/cards/search?q=${encodeURIComponent(`!"${name}"`)}&unique=prints&order=released`,
    );
    return list.data.map(toCard);
  } catch (err) {
    if (err instanceof NotFoundError) return [];
    throw err;
  }
}

export async function autocomplete(
  client: ScryfallClient,
  q: string,
): Promise<string[]> {
  const result = await client.request<{ data: string[] }>(
    `/cards/autocomplete?q=${encodeURIComponent(q)}`,
  );
  return result.data;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/scryfall/scryfall.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/scryfall/scryfall.ts src/scryfall/scryfall.test.ts
git commit -m "Add Scryfall endpoints and card mapping"
```

---

### Task 7: Card service (fetch + cache)

**Files:**

- Create: `src/services/cards.ts`
- Test: `src/services/cards.test.ts`

**Interfaces:**

- Consumes: `ScryfallClient` (Task 5); `searchCards`/`getPrintings` (Task 6); `upsertCard`/`getCard` (Task 2); `createDatabase` (Task 1); `Card` (Task 1).
- Produces:
  - `searchAndCache(db: Database, client: ScryfallClient, query: string): Promise<Card[]>` — searches Scryfall and upserts every result into the `cards` cache before returning.
  - `getPrintingsAndCache(db: Database, client: ScryfallClient, name: string): Promise<Card[]>` — same for the printing picker.

This is the seam that satisfies Scryfall's "cache what you fetch" rule: every card the user sees is persisted, so the collection/deck repos can always join against `cards`.

- [ ] **Step 1: Write the failing test**

Create `src/services/cards.test.ts`:

```ts
import { test, expect, mock } from "bun:test";
import { createDatabase } from "../db/database.ts";
import { getCard } from "../db/cards.ts";
import { ScryfallClient } from "../scryfall/client.ts";
import { searchAndCache, getPrintingsAndCache } from "./cards.ts";
import type { ScryfallCard } from "../scryfall/types.ts";

function rawBolt(overrides: Partial<ScryfallCard> = {}): ScryfallCard {
  return {
    id: "id-1",
    oracle_id: "oracle-bolt",
    name: "Lightning Bolt",
    set: "2xm",
    set_name: "Double Masters",
    collector_number: "129",
    mana_cost: "{R}",
    cmc: 1,
    type_line: "Instant",
    oracle_text: "Deal 3 damage.",
    colors: ["R"],
    color_identity: ["R"],
    rarity: "uncommon",
    image_uris: { normal: "http://img/bolt.png" },
    ...overrides,
  };
}

function client(body: unknown): ScryfallClient {
  const fetchFn = mock(
    async () => new Response(JSON.stringify(body), { status: 200 }),
  );
  return new ScryfallClient({
    fetch: fetchFn as unknown as typeof fetch,
    sleep: async () => {},
  });
}

test("searchAndCache persists every returned card into the cache", async () => {
  const db = createDatabase(":memory:");
  const cards = await searchAndCache(
    db,
    client({
      object: "list",
      data: [rawBolt(), rawBolt({ id: "id-2" })],
      has_more: false,
    }),
    "bolt",
  );
  expect(cards).toHaveLength(2);
  expect(getCard(db, "id-1")).not.toBeNull();
  expect(getCard(db, "id-2")).not.toBeNull();
});

test("getPrintingsAndCache persists printings", async () => {
  const db = createDatabase(":memory:");
  await getPrintingsAndCache(
    db,
    client({ object: "list", data: [rawBolt({ id: "p1" })], has_more: false }),
    "Lightning Bolt",
  );
  expect(getCard(db, "p1")).not.toBeNull();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/services/cards.test.ts`
Expected: FAIL — cannot resolve `./cards.ts`.

- [ ] **Step 3: Write the service**

Create `src/services/cards.ts`:

```ts
import type { Database } from "bun:sqlite";
import type { Card } from "../types.ts";
import { upsertCard } from "../db/cards.ts";
import { ScryfallClient } from "../scryfall/client.ts";
import { getPrintings, searchCards } from "../scryfall/scryfall.ts";

async function cacheAll(db: Database, cards: Card[]): Promise<Card[]> {
  for (const card of cards) upsertCard(db, card);
  return cards;
}

export async function searchAndCache(
  db: Database,
  client: ScryfallClient,
  query: string,
): Promise<Card[]> {
  return cacheAll(db, await searchCards(client, query));
}

export async function getPrintingsAndCache(
  db: Database,
  client: ScryfallClient,
  name: string,
): Promise<Card[]> {
  return cacheAll(db, await getPrintings(client, name));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/services/cards.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/services/cards.ts src/services/cards.test.ts
git commit -m "Add card service that caches fetched cards"
```

---

### Task 8: Deck summary computation (pure)

**Files:**

- Create: `src/services/deck-stats.ts`
- Test: `src/services/deck-stats.test.ts`

**Interfaces:**

- Consumes: `DeckCard` (Task 1).
- Produces:
  - `interface DeckSummary { totalCards: number; ownedCards: number; missingCards: number; colorCounts: Record<string, number>; manaCurve: Record<number, number> }`
  - `computeDeckSummary(cards: DeckCard[]): DeckSummary` — pure. `totalCards` = sum of quantities. `ownedCards` = sum of `min(quantity, ownedQuantity)`. `missingCards` = sum of `max(0, quantity - ownedQuantity)`. `colorCounts` keys are single-letter colors from `card.colorIdentity` (`"C"` when empty); each color gets the card's full quantity. `manaCurve` keys are `Math.floor(card.cmc)`; values are summed quantities.

- [ ] **Step 1: Write the failing test**

Create `src/services/deck-stats.test.ts`:

```ts
import { test, expect } from "bun:test";
import { computeDeckSummary } from "./deck-stats.ts";
import type { Card, DeckCard } from "../types.ts";

function deckCard(
  quantity: number,
  ownedQuantity: number,
  cardOverrides: Partial<Card>,
): DeckCard {
  const card: Card = {
    id: "id",
    oracleId: "o",
    name: "X",
    setCode: "s",
    setName: "S",
    collectorNumber: "1",
    manaCost: "",
    cmc: 0,
    typeLine: "",
    oracleText: "",
    colors: [],
    colorIdentity: [],
    rarity: "common",
    imageUri: null,
    ...cardOverrides,
  };
  return { cardId: card.id, quantity, ownedQuantity, card };
}

test("totals, owned, and missing", () => {
  const summary = computeDeckSummary([
    deckCard(4, 2, { cmc: 1 }), // missing 2
    deckCard(2, 5, { cmc: 3 }), // owned fully (owns more than needed)
  ]);
  expect(summary.totalCards).toBe(6);
  expect(summary.ownedCards).toBe(4); // 2 + 2
  expect(summary.missingCards).toBe(2);
});

test("colorCounts uses color identity, colorless counts as C", () => {
  const summary = computeDeckSummary([
    deckCard(4, 0, { colorIdentity: ["R"], cmc: 1 }),
    deckCard(2, 0, { colorIdentity: ["R", "G"], cmc: 2 }),
    deckCard(1, 0, { colorIdentity: [], cmc: 4 }),
  ]);
  expect(summary.colorCounts).toEqual({ R: 6, G: 2, C: 1 });
});

test("manaCurve buckets by floored cmc", () => {
  const summary = computeDeckSummary([
    deckCard(3, 0, { cmc: 1 }),
    deckCard(2, 0, { cmc: 1 }),
    deckCard(1, 0, { cmc: 3.5 }),
  ]);
  expect(summary.manaCurve).toEqual({ 1: 5, 3: 1 });
});

test("empty deck yields zeros", () => {
  const summary = computeDeckSummary([]);
  expect(summary.totalCards).toBe(0);
  expect(summary.ownedCards).toBe(0);
  expect(summary.missingCards).toBe(0);
  expect(summary.colorCounts).toEqual({});
  expect(summary.manaCurve).toEqual({});
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/services/deck-stats.test.ts`
Expected: FAIL — cannot resolve `./deck-stats.ts`.

- [ ] **Step 3: Write the module**

Create `src/services/deck-stats.ts`:

```ts
import type { DeckCard } from "../types.ts";

export interface DeckSummary {
  totalCards: number;
  ownedCards: number;
  missingCards: number;
  /** Copies contributing to each color identity letter; "C" for colorless. */
  colorCounts: Record<string, number>;
  /** Copies at each integer mana value bucket. */
  manaCurve: Record<number, number>;
}

export function computeDeckSummary(cards: DeckCard[]): DeckSummary {
  const summary: DeckSummary = {
    totalCards: 0,
    ownedCards: 0,
    missingCards: 0,
    colorCounts: {},
    manaCurve: {},
  };

  for (const entry of cards) {
    const qty = entry.quantity;
    summary.totalCards += qty;
    summary.ownedCards += Math.min(qty, entry.ownedQuantity);
    summary.missingCards += Math.max(0, qty - entry.ownedQuantity);

    const colors =
      entry.card.colorIdentity.length > 0 ? entry.card.colorIdentity : ["C"];
    for (const color of colors) {
      summary.colorCounts[color] = (summary.colorCounts[color] ?? 0) + qty;
    }

    const bucket = Math.floor(entry.card.cmc);
    summary.manaCurve[bucket] = (summary.manaCurve[bucket] ?? 0) + qty;
  }

  return summary;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/services/deck-stats.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/services/deck-stats.ts src/services/deck-stats.test.ts
git commit -m "Add deck summary computation"
```

---

### Task 9: UI display-format helpers (pure)

**Files:**

- Create: `src/ui/format.ts`
- Test: `src/ui/format.test.ts`

**Interfaces:**

- Consumes: `Card`, `CollectionEntry`, `DeckCard` (Task 1); `DeckSummary` (Task 8).
- Produces:
  - `ownershipLabel(ownedQuantity: number, needed: number): string` — `"✓"` when `owned >= needed`, else `"⚠ need N"`.
  - `collectionLine(entry: CollectionEntry): string` — e.g. `"3x Lightning Bolt (2XM) •foil"`.
  - `searchLine(card: Card): string` — e.g. `"Lightning Bolt  {R}  Instant  (2XM)"`.
  - `deckCardLine(entry: DeckCard): string` — e.g. `"4x Lightning Bolt (2XM)  ✓"`.
  - `summaryLine(summary: DeckSummary): string` — e.g. `"18 cards · owned 12 / missing 6 · R12 G4 C2"`.

- [ ] **Step 1: Write the failing test**

Create `src/ui/format.test.ts`:

```ts
import { test, expect } from "bun:test";
import {
  ownershipLabel,
  collectionLine,
  searchLine,
  deckCardLine,
  summaryLine,
} from "./format.ts";
import type { Card, CollectionEntry, DeckCard } from "../types.ts";
import type { DeckSummary } from "../services/deck-stats.ts";

function card(overrides: Partial<Card> = {}): Card {
  return {
    id: "id",
    oracleId: "o",
    name: "Lightning Bolt",
    setCode: "2xm",
    setName: "Double Masters",
    collectorNumber: "129",
    manaCost: "{R}",
    cmc: 1,
    typeLine: "Instant",
    oracleText: "",
    colors: ["R"],
    colorIdentity: ["R"],
    rarity: "uncommon",
    imageUri: null,
    ...overrides,
  };
}

test("ownershipLabel", () => {
  expect(ownershipLabel(3, 2)).toBe("✓");
  expect(ownershipLabel(2, 2)).toBe("✓");
  expect(ownershipLabel(1, 4)).toBe("⚠ need 3");
});

test("collectionLine shows quantity, set uppercased, and foil marker", () => {
  const entry: CollectionEntry = {
    cardId: "id",
    foil: true,
    quantity: 3,
    card: card(),
  };
  expect(collectionLine(entry)).toBe("3x Lightning Bolt (2XM) •foil");
});

test("collectionLine without foil omits the marker", () => {
  const entry: CollectionEntry = {
    cardId: "id",
    foil: false,
    quantity: 1,
    card: card(),
  };
  expect(collectionLine(entry)).toBe("1x Lightning Bolt (2XM)");
});

test("searchLine includes name, cost, type and set", () => {
  expect(searchLine(card())).toBe("Lightning Bolt  {R}  Instant  (2XM)");
});

test("deckCardLine appends the ownership label", () => {
  const entry: DeckCard = {
    cardId: "id",
    quantity: 4,
    ownedQuantity: 4,
    card: card(),
  };
  expect(deckCardLine(entry)).toBe("4x Lightning Bolt (2XM)  ✓");
});

test("summaryLine formats totals and colors", () => {
  const summary: DeckSummary = {
    totalCards: 18,
    ownedCards: 12,
    missingCards: 6,
    colorCounts: { R: 12, G: 4, C: 2 },
    manaCurve: { 1: 10, 2: 8 },
  };
  expect(summaryLine(summary)).toBe(
    "18 cards · owned 12 / missing 6 · R12 G4 C2",
  );
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test src/ui/format.test.ts`
Expected: FAIL — cannot resolve `./format.ts`.

- [ ] **Step 3: Write the helpers**

Create `src/ui/format.ts`:

```ts
import type { Card, CollectionEntry, DeckCard } from "../types.ts";
import type { DeckSummary } from "../services/deck-stats.ts";

export function ownershipLabel(ownedQuantity: number, needed: number): string {
  return ownedQuantity >= needed ? "✓" : `⚠ need ${needed - ownedQuantity}`;
}

export function collectionLine(entry: CollectionEntry): string {
  const foil = entry.foil ? " •foil" : "";
  return `${entry.quantity}x ${entry.card.name} (${entry.card.setCode.toUpperCase()})${foil}`;
}

export function searchLine(card: Card): string {
  const cost = card.manaCost || "—";
  return `${card.name}  ${cost}  ${card.typeLine}  (${card.setCode.toUpperCase()})`;
}

export function deckCardLine(entry: DeckCard): string {
  const label = ownershipLabel(entry.ownedQuantity, entry.quantity);
  return `${entry.quantity}x ${entry.card.name} (${entry.card.setCode.toUpperCase()})  ${label}`;
}

export function summaryLine(summary: DeckSummary): string {
  const colors = Object.entries(summary.colorCounts)
    .map(([color, count]) => `${color}${count}`)
    .join(" ");
  return `${summary.totalCards} cards · owned ${summary.ownedCards} / missing ${summary.missingCards} · ${colors}`;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test src/ui/format.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Run the full suite to confirm nothing regressed**

Run: `bun test`
Expected: PASS — all suites from Tasks 1–9 green.

- [ ] **Step 6: Commit**

```bash
git add src/ui/format.ts src/ui/format.test.ts
git commit -m "Add UI display-format helpers"
```

---

### Task 10: App shell, tabbed navigation, and entry point

**Files:**

- Create: `src/ui/App.tsx`
- Create: `src/ui/components/TabBar.tsx`
- Create: `src/ui/components/StatusBar.tsx`
- Modify: `src/index.tsx` (replace the scaffold demo)
- Create: `src/ui/views/SearchView.tsx` (placeholder — real content in Task 11)
- Create: `src/ui/views/CollectionView.tsx` (placeholder — real content in Task 12)
- Create: `src/ui/views/DecksView.tsx` (placeholder — real content in Task 13)

**Interfaces:**

- Consumes: `createDatabase` (Task 1), `ScryfallClient` (Task 5).
- Produces:
  - `type TabId = "collection" | "decks" | "search"` (exported from `TabBar.tsx`)
  - `TabBar({ tab }: { tab: TabId })` — a static row of tab labels with the active one highlighted.
  - `interface ViewProps { db: Database; client: ScryfallClient; setStatus: (message: string) => void }`
  - `App({ db, client }: { db: Database; client: ScryfallClient })` — renders `TabBar`, the active view, and a `StatusBar`. Global `Tab` cycles tabs. Quitting is handled by the renderer's `exitOnCtrlC` (Ctrl+C) — there is deliberately **no** bare-letter quit key, because letters are consumed by focused inputs.
  - `StatusBar({ tab, message }: { tab: TabId; message: string })`

> **OpenTUI notes (verified against installed `@opentui/core@0.4.4` and the `opentui` skill docs):**
>
> - Intrinsic elements are lowercase: `<box>` (flexbox container; props `flexDirection`, `flexGrow`, `padding`/`paddingX`/`paddingLeft`…, `margin*`, `gap`, `border`, `borderStyle`, `title`, `alignItems`, `justifyContent`, `width`/`height` as number or `"100%"`), `<text>` (children string; props `fg`, `attributes`), `<input>` (`placeholder`, `focused`, `onInput(value)`, `onSubmit(value)`), `<select>` (`options: {name, description, value}[]`, `focused`, `onChange(index, option)`, `onSelect(index, option)`).
> - **Focus model:** a component receives arrow/enter navigation only when `focused` is true, and OpenTUI routes those to it — but `useKeyboard` ALSO sees every key globally. So (a) never bind a bare letter that a focused `<input>` needs as text, and (b) only one element per screen should be `focused`.
> - **Key identity:** in `useKeyboard((key) => …)`, `key.name` is canonical — `"tab"`, `"return"` (Enter), `"escape"` (Esc), `"up"`/`"down"`, or a letter. For punctuation shortcuts (`+`, `-`, `=`), match `key.sequence` (the decoded character) instead of `key.name`. Bold text uses `attributes={TextAttributes.BOLD}` (import `TextAttributes` from `@opentui/core`).
> - This task is verified by running the app, not by unit tests.

- [ ] **Step 1: Create the three placeholder views**

Create `src/ui/views/SearchView.tsx`:

```tsx
import type { Database } from "bun:sqlite";
import type { ScryfallClient } from "../../scryfall/client.ts";

export interface ViewProps {
  db: Database;
  client: ScryfallClient;
  setStatus: (message: string) => void;
}

export function SearchView(_props: ViewProps) {
  return (
    <box padding={1}>
      <text>Search — coming in Task 11</text>
    </box>
  );
}
```

Create `src/ui/views/CollectionView.tsx`:

```tsx
import type { ViewProps } from "./SearchView.tsx";

export function CollectionView(_props: ViewProps) {
  return (
    <box padding={1}>
      <text>Collection — coming in Task 12</text>
    </box>
  );
}
```

Create `src/ui/views/DecksView.tsx`:

```tsx
import type { ViewProps } from "./SearchView.tsx";

export function DecksView(_props: ViewProps) {
  return (
    <box padding={1}>
      <text>Decks — coming in Task 13</text>
    </box>
  );
}
```

- [ ] **Step 2: Create the TabBar**

Create `src/ui/components/TabBar.tsx`:

```tsx
import { TextAttributes } from "@opentui/core";

export type TabId = "collection" | "decks" | "search";

export const TABS: { id: TabId; label: string }[] = [
  { id: "collection", label: "Collection" },
  { id: "decks", label: "Decks" },
  { id: "search", label: "Search" },
];

export function TabBar({ tab }: { tab: TabId }) {
  return (
    <box
      flexDirection="row"
      gap={2}
      paddingLeft={1}
      paddingRight={1}
      height={3}
      border
      borderStyle="single"
    >
      {TABS.map(({ id, label }) =>
        id === tab ? (
          <text
            key={id}
            fg="#ffffff"
            attributes={TextAttributes.BOLD}
          >{`[${label}]`}</text>
        ) : (
          <text key={id} fg="#8899aa">{` ${label} `}</text>
        ),
      )}
    </box>
  );
}
```

- [ ] **Step 3: Create the StatusBar**

Create `src/ui/components/StatusBar.tsx`:

```tsx
import type { TabId } from "./TabBar.tsx";

const HINTS: Record<TabId, string> = {
  collection: "↑/↓ move  +/- qty  x remove  Tab switch  ^C quit",
  decks: "↑/↓ move  n new  enter open  esc back  Tab switch  ^C quit",
  search: "type + enter to search  a add  f foil  d to deck  esc back  ^C quit",
};

export function StatusBar({ tab, message }: { tab: TabId; message: string }) {
  return (
    <box
      border
      borderStyle="single"
      paddingLeft={1}
      paddingRight={1}
      height={3}
    >
      <text fg="#8899aa">{message || HINTS[tab]}</text>
    </box>
  );
}
```

- [ ] **Step 4: Create the App shell**

Create `src/ui/App.tsx`:

```tsx
import { useState } from "react";
import type { Database } from "bun:sqlite";
import { useKeyboard } from "@opentui/react";
import type { ScryfallClient } from "../scryfall/client.ts";
import { TabBar, TABS, type TabId } from "./components/TabBar.tsx";
import { StatusBar } from "./components/StatusBar.tsx";
import { SearchView } from "./views/SearchView.tsx";
import { CollectionView } from "./views/CollectionView.tsx";
import { DecksView } from "./views/DecksView.tsx";

export function App({ db, client }: { db: Database; client: ScryfallClient }) {
  const [tabIndex, setTabIndex] = useState(0);
  const [status, setStatus] = useState("");
  const tab: TabId = TABS[tabIndex]!.id;

  // Global Tab cycles between views. Quitting is handled by exitOnCtrlC in the
  // renderer — no bare-letter quit key, since letters are consumed by inputs.
  useKeyboard((key) => {
    if (key.name === "tab") {
      setStatus("");
      setTabIndex((i) => (i + 1) % TABS.length);
    }
  });

  const viewProps = { db, client, setStatus };

  return (
    <box flexDirection="column" flexGrow={1}>
      <TabBar tab={tab} />
      <box flexGrow={1}>
        {tab === "collection" && <CollectionView {...viewProps} />}
        {tab === "decks" && <DecksView {...viewProps} />}
        {tab === "search" && <SearchView {...viewProps} />}
      </box>
      <StatusBar tab={tab} message={status} />
    </box>
  );
}
```

- [ ] **Step 5: Replace the scaffold entry point**

Replace the entire contents of `src/index.tsx`:

```tsx
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { createDatabase } from "./db/database.ts";
import { ScryfallClient } from "./scryfall/client.ts";
import { App } from "./ui/App.tsx";

const dbPath = process.env.CARD_LIBRARY_DB ?? "card-library.db";
const db = createDatabase(dbPath);
const client = new ScryfallClient();

const renderer = await createCliRenderer({ exitOnCtrlC: true });
createRoot(renderer).render(<App db={db} client={client} />);
```

- [ ] **Step 6: Typecheck**

Run: `bunx tsc --noEmit`
Expected: no errors. (If OpenTUI intrinsic-element props are typed more strictly than used, adjust props to match; do not add `any`.)

- [ ] **Step 7: Run the app and verify the shell manually**

Run: `bun run src/index.tsx`
Expected observations:

- A `[Collection]  Decks  Search` tab header renders at the top with the active tab bracketed and bold; the placeholder "Collection — coming in Task 12" shows below.
- Pressing `Tab` cycles Collection → Decks → Search → Collection; the bracketed/bold tab and the placeholder text move accordingly.
- The bottom status bar shows the per-tab hint text.
- Pressing `Ctrl+C` exits cleanly back to the shell prompt.

Press `Ctrl+C` to exit.

- [ ] **Step 8: Commit**

```bash
git add src/index.tsx src/ui
git commit -m "Add app shell with tabbed navigation"
```

---

### Task 11: Search view (search → results → add to collection/deck)

**Files:**

- Modify: `src/ui/views/SearchView.tsx` (replace placeholder)

**Interfaces:**

- Consumes: `ViewProps` (Task 10); `searchAndCache` (Task 7); `addToCollection` (Task 3); `listDecks`/`addCardToDeck` (Task 4); `searchLine` (Task 9); `useKeyboard` (`@opentui/react`); `Card` (Task 1).
- Produces: no new exported interfaces (self-contained view).

**Behavior:** The view has two focus modes tracked in state. In **`search` mode** the `<input>` is focused and receives typing; pressing Enter runs `searchAndCache` and, on non-empty results, switches to **`results` mode** where the `<select>` is focused for arrow navigation. Only in `results` mode do the shortcuts fire — `a` adds one non-foil copy of the highlighted printing to the collection, `f` adds one foil copy, `d` adds one copy to the most recently created deck (creating "My Deck" if none exists), and `escape` returns to `search` mode. Gating shortcuts on mode is what prevents the global `useKeyboard` handler from intercepting letters the user is typing into the search box. Each action reports via `setStatus`; Scryfall errors are caught and shown there, never thrown to the renderer.

> This is a prototype-level add flow: it adds the exact printing returned by search (Scryfall's `unique=cards` gives one representative printing per card), one copy at a time. The full printing-picker/quantity panel is deliberately deferred (see spec "Out of scope" refinements). This keeps the view within one testable-by-hand unit.

- [ ] **Step 1: Replace the SearchView implementation**

Replace the entire contents of `src/ui/views/SearchView.tsx`:

```tsx
import { useState } from "react";
import type { Database } from "bun:sqlite";
import { useKeyboard } from "@opentui/react";
import type { ScryfallClient } from "../../scryfall/client.ts";
import type { Card } from "../../types.ts";
import { searchAndCache } from "../../services/cards.ts";
import { addToCollection } from "../../db/collection.ts";
import { listDecks, addCardToDeck, createDeck } from "../../db/decks.ts";
import { searchLine } from "../format.ts";

export interface ViewProps {
  db: Database;
  client: ScryfallClient;
  setStatus: (message: string) => void;
}

export function SearchView({ db, client, setStatus }: ViewProps) {
  const [results, setResults] = useState<Card[]>([]);
  const [selected, setSelected] = useState(0);
  // "search" = typing in the input; "results" = navigating the results list.
  const [mode, setMode] = useState<"search" | "results">("search");

  async function runSearch(query: string) {
    if (query.trim() === "") return;
    setStatus(`Searching "${query}"…`);
    try {
      const cards = await searchAndCache(db, client, query);
      setResults(cards);
      setSelected(0);
      if (cards.length === 0) {
        setStatus("No cards found");
      } else {
        setMode("results");
        setStatus(
          `${cards.length} results — a add · f foil · d to deck · esc back`,
        );
      }
    } catch (err) {
      setStatus(`Search failed: ${(err as Error).message}`);
    }
  }

  function addToOwned(card: Card, foil: boolean) {
    addToCollection(db, card.id, foil, 1);
    setStatus(`Added ${foil ? "foil " : ""}${card.name} to collection`);
  }

  function addToDeck(card: Card) {
    const decks = listDecks(db);
    const deck = decks[0] ?? createDeck(db, "My Deck");
    addCardToDeck(db, deck.id, card.id, 1);
    setStatus(`Added ${card.name} to deck "${deck.name}"`);
  }

  useKeyboard((key) => {
    // Only act while navigating results, so letters typed into the search
    // input are never intercepted by these shortcuts.
    if (mode !== "results") return;
    if (key.name === "escape") {
      setMode("search");
      return;
    }
    const card = results[selected];
    if (!card) return;
    if (key.name === "a") addToOwned(card, false);
    else if (key.name === "f") addToOwned(card, true);
    else if (key.name === "d") addToDeck(card);
  });

  const options = results.map((card) => ({
    name: searchLine(card),
    description: card.oracleText.slice(0, 60),
    value: card.id,
  }));

  return (
    <box flexDirection="column" flexGrow={1} padding={1}>
      <input
        placeholder="Search cards (type a name, press enter)…"
        focused={mode === "search"}
        onSubmit={(value: string) => {
          void runSearch(value);
        }}
      />
      <box flexGrow={1} marginTop={1}>
        <select
          options={options}
          focused={mode === "results"}
          onChange={(index: number) => setSelected(index)}
        />
      </box>
    </box>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bunx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Run the app and verify manually** (requires network for Scryfall)

Run: `bun run src/index.tsx`, press `Tab` to reach the Search tab.
Expected observations:

- The input is focused on entry; typing `lightning bolt` echoes into it, and pressing Enter shows a results list with the result count in the status bar. Focus moves to the list.
- Arrowing changes the highlighted row (the list is now focused).
- Pressing `a` shows "Added Lightning Bolt to collection"; `f` shows "Added foil Lightning Bolt…"; `d` shows "Added Lightning Bolt to deck …".
- Pressing `esc` returns focus to the input so you can search again — and typing a name containing a shortcut letter (e.g. `d`/`a`) types normally without triggering an add.
- A nonsense query (`zzzznope`) shows "No cards found" and stays in search mode, without crashing.
- Disconnecting the network and searching shows "Search failed: …" without crashing.

Press `Ctrl+C` to exit.

- [ ] **Step 4: Commit**

```bash
git add src/ui/views/SearchView.tsx
git commit -m "Implement search view with add-to-collection/deck"
```

---

### Task 12: Collection view (list, adjust quantity, remove)

**Files:**

- Modify: `src/ui/views/CollectionView.tsx` (replace placeholder)

**Interfaces:**

- Consumes: `ViewProps` (Task 10); `listCollection`/`setCollectionQuantity`/`removeFromCollection` (Task 3); `collectionLine` (Task 9); `useKeyboard`; `CollectionEntry` (Task 1).

**Behavior:** Renders `listCollection` as a `<select>`. `+`/`-` adjust the highlighted entry's quantity by one (via `setCollectionQuantity`, which deletes at zero); `x` removes it. The list re-reads from the DB after each mutation so it always reflects stored state.

- [ ] **Step 1: Replace the CollectionView implementation**

Replace the entire contents of `src/ui/views/CollectionView.tsx`:

```tsx
import { useEffect, useState } from "react";
import { useKeyboard } from "@opentui/react";
import type { ViewProps } from "./SearchView.tsx";
import type { CollectionEntry } from "../../types.ts";
import {
  listCollection,
  setCollectionQuantity,
  removeFromCollection,
} from "../../db/collection.ts";
import { collectionLine } from "../format.ts";

export function CollectionView({ db, setStatus }: ViewProps) {
  const [entries, setEntries] = useState<CollectionEntry[]>([]);
  const [selected, setSelected] = useState(0);

  function refresh() {
    setEntries(listCollection(db));
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useKeyboard((key) => {
    const entry = entries[selected];
    if (!entry) return;
    // Punctuation is matched on `sequence` (the decoded character); `x` is a
    // letter so `name` is reliable. The focused <select> handles arrows itself.
    if (key.sequence === "+" || key.sequence === "=") {
      setCollectionQuantity(db, entry.cardId, entry.foil, entry.quantity + 1);
      setStatus(`${entry.card.name}: ${entry.quantity + 1}`);
      refresh();
    } else if (key.sequence === "-") {
      setCollectionQuantity(db, entry.cardId, entry.foil, entry.quantity - 1);
      setStatus(`${entry.card.name}: ${entry.quantity - 1}`);
      refresh();
    } else if (key.name === "x") {
      removeFromCollection(db, entry.cardId, entry.foil);
      setStatus(`Removed ${entry.card.name}`);
      refresh();
    }
  });

  if (entries.length === 0) {
    return (
      <box padding={1}>
        <text fg="#8899aa">No cards yet. Add some from the Search tab.</text>
      </box>
    );
  }

  const options = entries.map((entry) => ({
    name: collectionLine(entry),
    description: entry.card.typeLine,
    value: `${entry.cardId}:${entry.foil}`,
  }));

  return (
    <box flexGrow={1} padding={1}>
      <select
        options={options}
        focused
        onChange={(index: number) => setSelected(index)}
      />
    </box>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bunx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Run the app and verify manually**

Run: `bun run src/index.tsx` (add a couple of cards from Search first, then `Tab` to Collection).
Expected observations:

- Cards you added appear as `Nx Name (SET)` rows, sorted by name; the list is focused so arrows move the highlight.
- `+` increases the highlighted quantity (status bar updates); `-` decreases it; hitting `-` at 1 removes the row.
- `x` removes the highlighted row.
- With an empty collection, the "No cards yet" hint shows.

Press `Ctrl+C` to exit.

- [ ] **Step 4: Commit**

```bash
git add src/ui/views/CollectionView.tsx
git commit -m "Implement collection view"
```

---

### Task 13: Decks view (list, create, deck detail with ownership + summary)

**Files:**

- Modify: `src/ui/views/DecksView.tsx` (replace placeholder)

**Interfaces:**

- Consumes: `ViewProps` (Task 10); `listDecks`/`createDeck`/`getDeckCards`/`setDeckCardQuantity` (Task 4); `computeDeckSummary` (Task 8); `deckCardLine`/`summaryLine` (Task 9); `useKeyboard`; `Deck`/`DeckCard` (Task 1).

**Behavior:** Two modes in one view. **List mode** shows `listDecks` in a `<select>`; `n` creates a new deck named `Deck N` (N = current count + 1); `enter` opens the highlighted deck. **Detail mode** shows the deck's cards via `getDeckCards` (each line ends with the ownership indicator) plus a `summaryLine` computed from `computeDeckSummary`; `+`/`-` adjust the highlighted card's quantity; `escape` returns to list mode.

- [ ] **Step 1: Replace the DecksView implementation**

Replace the entire contents of `src/ui/views/DecksView.tsx`:

```tsx
import { useEffect, useState } from "react";
import { TextAttributes } from "@opentui/core";
import { useKeyboard } from "@opentui/react";
import type { ViewProps } from "./SearchView.tsx";
import type { Deck, DeckCard } from "../../types.ts";
import {
  listDecks,
  createDeck,
  getDeckCards,
  setDeckCardQuantity,
} from "../../db/decks.ts";
import { computeDeckSummary } from "../../services/deck-stats.ts";
import { deckCardLine, summaryLine } from "../format.ts";

export function DecksView({ db, setStatus }: ViewProps) {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [openDeck, setOpenDeck] = useState<Deck | null>(null);
  const [cards, setCards] = useState<DeckCard[]>([]);
  const [selectedCard, setSelectedCard] = useState(0);

  function refreshDecks() {
    setDecks(listDecks(db));
  }

  function refreshCards(deck: Deck) {
    setCards(getDeckCards(db, deck.id));
  }

  function openDeckAt(index: number) {
    const deck = decks[index];
    if (!deck) return;
    setOpenDeck(deck);
    setSelectedCard(0);
    refreshCards(deck);
  }

  useEffect(() => {
    refreshDecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useKeyboard((key) => {
    if (openDeck === null) {
      // List mode: `n` creates a deck; opening is the list's onSelect (Enter).
      if (key.name === "n") {
        const deck = createDeck(db, `Deck ${decks.length + 1}`);
        setStatus(`Created "${deck.name}"`);
        refreshDecks();
      }
      return;
    }
    // Detail mode
    if (key.name === "escape") {
      setOpenDeck(null);
      refreshDecks();
      return;
    }
    const card = cards[selectedCard];
    if (!card) return;
    if (key.sequence === "+" || key.sequence === "=") {
      setDeckCardQuantity(db, openDeck.id, card.cardId, card.quantity + 1);
      refreshCards(openDeck);
    } else if (key.sequence === "-") {
      setDeckCardQuantity(db, openDeck.id, card.cardId, card.quantity - 1);
      refreshCards(openDeck);
    }
  });

  if (openDeck === null) {
    if (decks.length === 0) {
      return (
        <box padding={1}>
          <text fg="#8899aa">No decks yet. Press n to create one.</text>
        </box>
      );
    }
    const options = decks.map((deck) => ({
      name: deck.name,
      description: "",
      value: String(deck.id),
    }));
    return (
      <box flexGrow={1} padding={1}>
        <select
          options={options}
          focused
          onSelect={(i: number) => openDeckAt(i)}
        />
      </box>
    );
  }

  const summary = computeDeckSummary(cards);
  const cardOptions = cards.map((entry) => ({
    name: deckCardLine(entry),
    description: "",
    value: entry.cardId,
  }));

  return (
    <box flexDirection="column" flexGrow={1} padding={1}>
      <text attributes={TextAttributes.BOLD}>{openDeck.name}</text>
      <text fg="#8899aa">{summaryLine(summary)}</text>
      <box flexGrow={1} marginTop={1}>
        {cards.length === 0 ? (
          <text fg="#8899aa">
            Empty deck. Add cards from the Search tab (press d on a result).
          </text>
        ) : (
          <select
            options={cardOptions}
            focused
            onChange={(i: number) => setSelectedCard(i)}
          />
        )}
      </box>
      <text fg="#8899aa">esc: back +/-: quantity</text>
    </box>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `bunx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Run the app and verify manually**

Run: `bun run src/index.tsx`, `Tab` to Decks.
Expected observations:

- With no decks, the "No decks yet" hint shows; `n` creates "Deck 1" and it appears in the focused list.
- From the Search tab, adding a card with `d` puts it into the most recent deck.
- With the deck list focused, arrows move the highlight and `Enter` opens the highlighted deck; its cards show, each ending in `✓` (if you own enough across any printing) or `⚠ need N`, plus a bold deck title and a summary line with totals, owned/missing, and color counts.
- `+`/`-` change a card's quantity and the summary updates; `escape` returns to the deck list.

Press `Ctrl+C` to exit.

- [ ] **Step 4: Run the full test suite**

Run: `bun test`
Expected: PASS — all unit suites (Tasks 1–9) still green.

- [ ] **Step 5: Commit**

```bash
git add src/ui/views/DecksView.tsx
git commit -m "Implement decks view with ownership indicators"
```

---

## Self-Review

**Spec coverage:**

- Collection by printing + foil → Tasks 1 (schema `UNIQUE(card_id, foil)`), 3 (collection repo), 12 (view). ✓
- Decks + hybrid ownership indicator by `oracle_id` → Tasks 1, 4 (`getDeckCards` correlated subquery on `oracle_id`), 9 (`ownershipLabel`), 13 (view). ✓
- Tabbed navigation → Task 10 (`TabBar` + global `Tab`; quit via `exitOnCtrlC`). ✓
- Scryfall client rules (headers, ≥100ms throttle, typed errors, caching) → Tasks 5 (client), 6 (endpoints), 7 (cache-on-fetch). ✓
- Search / Collection / Decks flows → Tasks 11, 12, 13. ✓
- Error handling in StatusBar (non-fatal) → Tasks 10 (StatusBar), 11 (try/catch → setStatus). ✓
- Testing strategy (client via mocked fetch, repos via `:memory:`, UI manual) → Tasks 5–9 unit tests; 10–13 manual verification steps. ✓
- Deck summary (totals, color breakdown, mana curve) → Task 8. ✓

**Deliberate spec refinements** (noted so the implementer isn't surprised): the `cards.data` raw-JSON column from the spec is dropped — the mapped columns are sufficient and keep the DB layer free of Scryfall types. The search "add" flow adds the printing returned by `unique=cards` one copy at a time rather than opening a full printing-picker/quantity panel; the picker is deferred to keep each view a single hand-testable unit. Both are within the spec's prototype intent.

**OpenTUI-driven UI decisions** (from the `opentui` skill docs, applied in Tasks 10–13): the tab header is a static highlighted `TabBar` (not an interactive `<tab-select>`, which can't be externally driven and would contend for focus with the views' `<select>`s); quitting is via the renderer's `exitOnCtrlC` rather than a bare `q` key, because `useKeyboard` is global and letters must reach focused inputs; exactly one element per screen is `focused`; the SearchView gates its `a`/`f`/`d` shortcuts behind a `results` focus mode; and punctuation shortcuts (`+`/`-`/`=`) are matched on `key.sequence` while named keys (`tab`/`return`/`escape`) and letters use `key.name`.

**Placeholder scan:** No `TBD`/`TODO`/"implement later"/"add error handling" left; every code step contains full code. ✓

**Type consistency:** `TabId` and `TABS` are defined once in `TabBar.tsx` and imported by `App.tsx`/`StatusBar.tsx`; `ViewProps` is defined once in `SearchView.tsx` and imported by the other views; `Card`/`CollectionEntry`/`Deck`/`DeckCard` come from `src/types.ts`; `DeckSummary` from `deck-stats.ts`. Repo function names (`addToCollection`, `setCollectionQuantity`, `ownedCountByOracle`, `getDeckCards`, `setDeckCardQuantity`) are used identically across their producing and consuming tasks. ✓
