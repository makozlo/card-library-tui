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
  const calls = (fetchFn as unknown as { mock: { calls: unknown[][] } }).mock
    .calls;
  const url = calls[0]?.[0];
  if (typeof url !== "string") throw new Error("Expected url to be a string");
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
