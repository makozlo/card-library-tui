import type { Database } from "bun:sqlite";
import type { Card } from "../types.ts";

/** Shape of a row from the `cards` table. */
interface CardRow {
  id: string;
  oracle_id: string;
  name: string;
  set_code: string;
  set_name: string;
  collector_number: string;
  mana_cost: string;
  cmc: number;
  type_line: string;
  oracle_text: string;
  colors: string;
  color_identity: string;
  rarity: string;
  image_uri: string | null;
}

function rowToCard(row: CardRow): Card {
  return {
    id: row.id,
    oracleId: row.oracle_id,
    name: row.name,
    setCode: row.set_code,
    setName: row.set_name,
    collectorNumber: row.collector_number,
    manaCost: row.mana_cost,
    cmc: row.cmc,
    typeLine: row.type_line,
    oracleText: row.oracle_text,
    colors: JSON.parse(row.colors) as string[],
    colorIdentity: JSON.parse(row.color_identity) as string[],
    rarity: row.rarity,
    imageUri: row.image_uri,
  };
}

export function upsertCard(db: Database, card: Card): void {
  db.query(
    `INSERT INTO cards
       (id, oracle_id, name, set_code, set_name, collector_number, mana_cost,
        cmc, type_line, oracle_text, colors, color_identity, rarity, image_uri, cached_at)
     VALUES
       ($id, $oracle_id, $name, $set_code, $set_name, $collector_number, $mana_cost,
        $cmc, $type_line, $oracle_text, $colors, $color_identity, $rarity, $image_uri, $cached_at)
     ON CONFLICT(id) DO UPDATE SET
       oracle_id = excluded.oracle_id,
       name = excluded.name,
       set_code = excluded.set_code,
       set_name = excluded.set_name,
       collector_number = excluded.collector_number,
       mana_cost = excluded.mana_cost,
       cmc = excluded.cmc,
       type_line = excluded.type_line,
       oracle_text = excluded.oracle_text,
       colors = excluded.colors,
       color_identity = excluded.color_identity,
       rarity = excluded.rarity,
       image_uri = excluded.image_uri,
       cached_at = excluded.cached_at`,
  ).run({
    $id: card.id,
    $oracle_id: card.oracleId,
    $name: card.name,
    $set_code: card.setCode,
    $set_name: card.setName,
    $collector_number: card.collectorNumber,
    $mana_cost: card.manaCost,
    $cmc: card.cmc,
    $type_line: card.typeLine,
    $oracle_text: card.oracleText,
    $colors: JSON.stringify(card.colors),
    $color_identity: JSON.stringify(card.colorIdentity),
    $rarity: card.rarity,
    $image_uri: card.imageUri,
    $cached_at: Date.now(),
  });
}

export function getCard(db: Database, id: string): Card | null {
  const row = db
    .query("SELECT * FROM cards WHERE id = ?")
    .get(id) as CardRow | null;
  return row ? rowToCard(row) : null;
}

export function getPrintingsByOracle(db: Database, oracleId: string): Card[] {
  const rows = db
    .query("SELECT * FROM cards WHERE oracle_id = ? ORDER BY set_code")
    .all(oracleId) as CardRow[];
  return rows.map(rowToCard);
}
