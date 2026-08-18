# MTG Card Library TUI — Design

**Date:** 2026-07-18
**Status:** Approved

## Purpose

A terminal UI (TUI) prototype for tracking a Magic: the Gathering collection and
building decks. All card data comes from the [Scryfall API](https://scryfall.com/docs/api).
This is a prototype: prove the core loop (search → own → build) end-to-end, defer
polish.

## Decisions (locked)

| Decision                       | Choice                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| MVP scope                      | Collection **and** decks, both functional in v1                                      |
| Deck ↔ collection relationship | **Hybrid** — add any card to a deck freely; show an ownership indicator, never block |
| Collection granularity         | **By printing + foil**, each with a quantity                                         |
| Navigation model               | **Tabbed** (Collection / Decks / Search)                                             |
| Persistence                    | **`bun:sqlite`** (Bun's built-in driver; also serves as the Scryfall cache)          |

## Stack

- **Runtime:** Bun (built-in SQLite via `bun:sqlite`, native `fetch`, `bun test`).
- **UI:** OpenTUI (`@opentui/core`, `@opentui/react`) — React's component model rendered
  to terminal cells with flexbox layout.
- **Language:** TypeScript (strict).

## Architecture & module boundaries

Three layers with a strict dependency direction: **UI → services/repos → (db | scryfall)**.
The network client never touches the DB or React; the DB layer never touches the network;
React components never call `fetch` or SQL directly.

```
src/
  index.tsx              # entry: create renderer, run migrations, render <App/>
  types.ts               # shared domain types (Card, CollectionEntry, Deck, DeckCard)
  scryfall/
    client.ts            # throttled fetch wrapper: headers, rate-limit, error mapping
    scryfall.ts          # typed endpoints (searchCards, getPrintings, autocomplete)
    types.ts             # subset of Scryfall's response shapes
  db/
    database.ts          # open bun:sqlite, run schema migrations
    cards.ts             # card-cache repo (upsert/get printings)
    collection.ts        # collection repo (add/adjust/remove/list)
    decks.ts             # deck repo (CRUD + ownership join)
  ui/
    App.tsx              # tab state, global keybindings, layout
    components/          # TabBar, StatusBar, CardRow, TextInput
    views/               # CollectionView, DecksView, SearchView
```

**Rationale:** Terminal UIs are painful to test directly, so all real logic
(rate-limiting, caching, ownership math) lives in `scryfall/` and `db/`, which are
testable with a mocked `fetch` and an in-memory SQLite. The React layer stays thin
enough that leaving it to manual verification is an acceptable trade-off.

## Data model (SQLite schema)

### `cards` — the Scryfall cache (one row per _printing_)

| Column             | Type    | Notes                                                          |
| ------------------ | ------- | -------------------------------------------------------------- |
| `id`               | TEXT PK | Scryfall card id                                               |
| `oracle_id`        | TEXT    | Stable per-card identity across printings (used for ownership) |
| `name`             | TEXT    |                                                                |
| `set_code`         | TEXT    |                                                                |
| `set_name`         | TEXT    |                                                                |
| `collector_number` | TEXT    |                                                                |
| `mana_cost`        | TEXT    |                                                                |
| `cmc`              | REAL    |                                                                |
| `type_line`        | TEXT    |                                                                |
| `oracle_text`      | TEXT    |                                                                |
| `colors`           | TEXT    | JSON array                                                     |
| `color_identity`   | TEXT    | JSON array                                                     |
| `rarity`           | TEXT    |                                                                |
| `image_uri`        | TEXT    | normal/small image URL (stored, not necessarily rendered)      |
| `data`             | TEXT    | raw Scryfall JSON for anything not columned                    |
| `cached_at`        | INTEGER | epoch ms                                                       |

### `collection`

| Column     | Type       | Notes        |
| ---------- | ---------- | ------------ |
| `id`       | INTEGER PK |              |
| `card_id`  | TEXT       | → `cards.id` |
| `foil`     | INTEGER    | 0/1          |
| `quantity` | INTEGER    |              |

`UNIQUE(card_id, foil)` — re-adding the same printing+foil increments quantity via UPSERT.

### `decks`

| Column       | Type       |
| ------------ | ---------- |
| `id`         | INTEGER PK |
| `name`       | TEXT       |
| `created_at` | INTEGER    |

### `deck_cards`

| Column     | Type       | Notes        |
| ---------- | ---------- | ------------ |
| `id`       | INTEGER PK |              |
| `deck_id`  | INTEGER    | → `decks.id` |
| `card_id`  | TEXT       | → `cards.id` |
| `quantity` | INTEGER    |              |

`UNIQUE(deck_id, card_id)`.

### Ownership (the hybrid indicator)

Computed by matching on **`oracle_id`, not the exact printing** — in real MTG any
printing of a card is interchangeable in a deck. "Owned" for a deck card = sum of
`collection.quantity` across all printings sharing that card's `oracle_id`. A deck row
shows `✓` when owned ≥ needed, otherwise `⚠ need N`.

## Scryfall service

`client.ts` enforces the [API docs](https://scryfall.com/docs/api) rules in one place:

- **Throttle:** a promise queue guaranteeing ≥100ms between requests (docs ask for
  ~10 req/s max with a 50–100ms delay).
- **Headers:** `User-Agent: card-library-tui/0.1` and `Accept: application/json` on
  every request (the docs reject requests that omit these).
- **Errors:** maps `404 → NotFound`, `429 → RateLimited` (back off + retry once),
  other non-2xx → `ScryfallError`, so callers get typed failures instead of raw
  responses.

`scryfall.ts` exposes typed endpoints:

- `searchCards(q)` → `/cards/search` (first page, `unique=cards`) — the search list.
- `getPrintings(name)` → `/cards/search?q=!"name"&unique=prints&order=released` — the
  printing picker used when adding a specific printing.
- `autocomplete(q)` → `/cards/autocomplete` — name suggestions.

All fetched cards are upserted into the `cards` table so repeated views never re-hit
the API (satisfies the docs' caching guidance).

## UI flows (tabbed)

- **Search tab:** text input → Enter runs `searchCards` → results list
  (name · cost · type · set). On a selected result: `a` = add to collection,
  `d` = add to a deck. Adding opens an inline panel: pick printing (defaults to the
  shown one, cyclable), toggle foil, set quantity, confirm.
- **Collection tab:** grouped list `3x Lightning Bolt (2XM) •foil`, sorted by name.
  `+`/`-` adjust quantity, `x` remove, `/` jumps to Search.
- **Decks tab:** list of decks; `n` creates one. Enter opens deck detail: cards with
  the ownership indicator plus a summary line (total cards, color breakdown, mana
  curve). `+`/`-`/`x` edit quantities.
- **Global:** `Tab` cycles tabs, `q` quits, a bottom **StatusBar** shows context keys
  and any Scryfall error/loading state. Errors never crash the app.

## Error handling

- Scryfall/network errors surface non-fatally in the StatusBar (network down, card not
  found, rate-limited). Typed `ScryfallError` variants drive the message.
- DB constraint conflicts are handled by UPSERT (`ON CONFLICT`), not exceptions.

## Testing

`bun test`:

1. **Scryfall client** — throttle timing, required headers, and error mapping against a
   mocked `fetch`.
2. **Repos** — against an in-memory `:memory:` SQLite, including the ownership join.
3. **UI** — left to manual verification, since logic lives below it.

## Out of scope (YAGNI — deferred, not designed)

- Card image rendering in the terminal.
- Format/legality enforcement and deck-size validation.
- Price tracking.
- Scryfall bulk-data import (live search + local cache is sufficient at prototype scale).
