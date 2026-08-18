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
