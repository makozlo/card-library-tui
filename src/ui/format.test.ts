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
