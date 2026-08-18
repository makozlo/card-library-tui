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
