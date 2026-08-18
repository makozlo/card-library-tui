import { test, expect } from "bun:test";
import { createDatabase } from "./database.ts";

test("createDatabase creates all four tables", () => {
  const db = createDatabase(":memory:");
  const rows = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  const names = rows.map((r) => r.name);
  expect(names).toContain("cards");
  expect(names).toContain("collection");
  expect(names).toContain("decks");
  expect(names).toContain("deck_cards");
  db.close();
});

test("collection enforces one row per (card_id, foil)", () => {
  const db = createDatabase(":memory:");
  db.run(
    "INSERT INTO cards (id, oracle_id, name, set_code, set_name, collector_number, mana_cost, cmc, type_line, oracle_text, colors, color_identity, rarity, image_uri, cached_at) VALUES ('a','o','X','set','Set','1','',0,'','','[]','[]','common',NULL,0)",
  );
  db.run("INSERT INTO collection (card_id, foil, quantity) VALUES ('a', 0, 1)");
  expect(() =>
    db.run(
      "INSERT INTO collection (card_id, foil, quantity) VALUES ('a', 0, 1)",
    ),
  ).toThrow();
  db.close();
});
