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
