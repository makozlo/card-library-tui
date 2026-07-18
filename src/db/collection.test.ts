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
