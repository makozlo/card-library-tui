import type { Database } from "bun:sqlite";
import type { Card, CollectionEntry } from "../types.ts";

interface CollectionJoinRow {
  card_id: string;
  foil: number;
  quantity: number;
  // joined card columns (prefixed to avoid clashes handled via aliases below)
  c_id: string;
  c_oracle_id: string;
  c_name: string;
  c_set_code: string;
  c_set_name: string;
  c_collector_number: string;
  c_mana_cost: string;
  c_cmc: number;
  c_type_line: string;
  c_oracle_text: string;
  c_colors: string;
  c_color_identity: string;
  c_rarity: string;
  c_image_uri: string | null;
}

function joinRowToCard(row: CollectionJoinRow): Card {
  return {
    id: row.c_id,
    oracleId: row.c_oracle_id,
    name: row.c_name,
    setCode: row.c_set_code,
    setName: row.c_set_name,
    collectorNumber: row.c_collector_number,
    manaCost: row.c_mana_cost,
    cmc: row.c_cmc,
    typeLine: row.c_type_line,
    oracleText: row.c_oracle_text,
    colors: JSON.parse(row.c_colors) as string[],
    colorIdentity: JSON.parse(row.c_color_identity) as string[],
    rarity: row.c_rarity,
    imageUri: row.c_image_uri,
  };
}

export function addToCollection(
  db: Database,
  cardId: string,
  foil: boolean,
  quantity: number,
): void {
  db.query(
    `INSERT INTO collection (card_id, foil, quantity)
     VALUES ($card_id, $foil, $quantity)
     ON CONFLICT(card_id, foil)
       DO UPDATE SET quantity = quantity + excluded.quantity`,
  ).run({ $card_id: cardId, $foil: foil ? 1 : 0, $quantity: quantity });
}

export function setCollectionQuantity(
  db: Database,
  cardId: string,
  foil: boolean,
  quantity: number,
): void {
  if (quantity <= 0) {
    removeFromCollection(db, cardId, foil);
    return;
  }
  db.query(
    `INSERT INTO collection (card_id, foil, quantity)
     VALUES ($card_id, $foil, $quantity)
     ON CONFLICT(card_id, foil) DO UPDATE SET quantity = excluded.quantity`,
  ).run({ $card_id: cardId, $foil: foil ? 1 : 0, $quantity: quantity });
}

export function removeFromCollection(
  db: Database,
  cardId: string,
  foil: boolean,
): void {
  db.query("DELETE FROM collection WHERE card_id = ? AND foil = ?").run(
    cardId,
    foil ? 1 : 0,
  );
}

export function listCollection(db: Database): CollectionEntry[] {
  const rows = db
    .query(
      `SELECT col.card_id, col.foil, col.quantity,
              k.id AS c_id, k.oracle_id AS c_oracle_id, k.name AS c_name,
              k.set_code AS c_set_code, k.set_name AS c_set_name,
              k.collector_number AS c_collector_number, k.mana_cost AS c_mana_cost,
              k.cmc AS c_cmc, k.type_line AS c_type_line, k.oracle_text AS c_oracle_text,
              k.colors AS c_colors, k.color_identity AS c_color_identity,
              k.rarity AS c_rarity, k.image_uri AS c_image_uri
       FROM collection col
       JOIN cards k ON k.id = col.card_id
       ORDER BY k.name, k.set_code, col.foil`,
    )
    .all() as CollectionJoinRow[];
  return rows.map((row) => ({
    cardId: row.card_id,
    foil: row.foil === 1,
    quantity: row.quantity,
    card: joinRowToCard(row),
  }));
}

export function ownedCountByOracle(db: Database, oracleId: string): number {
  const row = db
    .query(
      `SELECT COALESCE(SUM(col.quantity), 0) AS total
       FROM collection col
       JOIN cards k ON k.id = col.card_id
       WHERE k.oracle_id = ?`,
    )
    .get(oracleId) as { total: number };
  return row.total;
}
