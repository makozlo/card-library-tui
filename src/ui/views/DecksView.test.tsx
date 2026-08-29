import { test, expect } from "bun:test";
import { DecksView } from "./DecksView.tsx";
import { upsertCard } from "../../db/cards.ts";
import { createDeck, addCardToDeck } from "../../db/decks.ts";
import {
  renderView,
  stubClient,
  testCard,
  testDatabase,
} from "./test-support.tsx";

test("deck names are visible in the rendered frame", async () => {
  const db = testDatabase();
  createDeck(db, "Burn");

  const view = await renderView(
    <DecksView db={db} client={stubClient([])} setStatus={() => {}} />,
  );
  await view.waitForText("Burn");

  expect(view.frame()).toContain("Burn");
  view.destroy();
});

test("cards in an opened deck are visible in the rendered frame", async () => {
  const db = testDatabase();
  const deck = createDeck(db, "Burn");
  upsertCard(db, testCard({ id: "id-1", name: "Lightning Bolt" }));
  addCardToDeck(db, deck.id, "id-1", 4);

  const view = await renderView(
    <DecksView db={db} client={stubClient([])} setStatus={() => {}} />,
  );
  view.mockInput.pressEnter();
  await view.waitForText("4x Lightning Bolt");

  expect(view.frame()).toContain("4x Lightning Bolt");
  view.destroy();
});
