import { test, expect } from "bun:test";
import { CollectionView } from "./CollectionView.tsx";
import { upsertCard } from "../../db/cards.ts";
import { addToCollection } from "../../db/collection.ts";
import {
  renderView,
  stubClient,
  testCard,
  testDatabase,
} from "./test-support.tsx";

test("collection entries are visible in the rendered frame", async () => {
  const db = testDatabase();
  upsertCard(db, testCard({ id: "id-1", name: "Lightning Bolt" }));
  addToCollection(db, "id-1", false, 3);

  const view = await renderView(
    <CollectionView db={db} client={stubClient([])} setStatus={() => {}} />,
  );
  await view.waitForText("3x Lightning Bolt");

  expect(view.frame()).toContain("3x Lightning Bolt");
  view.destroy();
});
