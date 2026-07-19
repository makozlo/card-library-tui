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
