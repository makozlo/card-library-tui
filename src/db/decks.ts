import type { Database } from "bun:sqlite";
import type { Card, Deck, DeckCard } from "../types.ts";

interface DeckRow {
  id: number;
  name: string;
  created_at: number;
}

interface DeckCardJoinRow {
  card_id: string;
  quantity: number;
  owned_quantity: number;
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

function joinRowToCard(row: DeckCardJoinRow): Card {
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

export function createDeck(db: Database, name: string): Deck {
  const createdAt = Date.now();
  const result = db
    .query("INSERT INTO decks (name, created_at) VALUES (?, ?)")
    .run(name, createdAt);
  return { id: Number(result.lastInsertRowid), name, createdAt };
}

export function listDecks(db: Database): Deck[] {
  const rows = db
    .query(
      "SELECT id, name, created_at FROM decks ORDER BY created_at DESC, name",
    )
    .all() as DeckRow[];
  return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at }));
}

export function deleteDeck(db: Database, deckId: number): void {
  db.query("DELETE FROM decks WHERE id = ?").run(deckId);
}

export function addCardToDeck(
  db: Database,
  deckId: number,
  cardId: string,
  quantity: number,
): void {
  db.query(
    `INSERT INTO deck_cards (deck_id, card_id, quantity)
     VALUES ($deck_id, $card_id, $quantity)
     ON CONFLICT(deck_id, card_id)
       DO UPDATE SET quantity = quantity + excluded.quantity`,
  ).run({ $deck_id: deckId, $card_id: cardId, $quantity: quantity });
}

export function setDeckCardQuantity(
  db: Database,
  deckId: number,
  cardId: string,
  quantity: number,
): void {
  if (quantity <= 0) {
    db.query("DELETE FROM deck_cards WHERE deck_id = ? AND card_id = ?").run(
      deckId,
      cardId,
    );
    return;
  }
  db.query(
    `INSERT INTO deck_cards (deck_id, card_id, quantity)
     VALUES ($deck_id, $card_id, $quantity)
     ON CONFLICT(deck_id, card_id) DO UPDATE SET quantity = excluded.quantity`,
  ).run({ $deck_id: deckId, $card_id: cardId, $quantity: quantity });
}

export function getDeckCards(db: Database, deckId: number): DeckCard[] {
  const rows = db
    .query(
      `SELECT dc.card_id, dc.quantity,
              (SELECT COALESCE(SUM(col.quantity), 0)
                 FROM collection col
                 JOIN cards ck ON ck.id = col.card_id
                 WHERE ck.oracle_id = k.oracle_id) AS owned_quantity,
              k.id AS c_id, k.oracle_id AS c_oracle_id, k.name AS c_name,
              k.set_code AS c_set_code, k.set_name AS c_set_name,
              k.collector_number AS c_collector_number, k.mana_cost AS c_mana_cost,
              k.cmc AS c_cmc, k.type_line AS c_type_line, k.oracle_text AS c_oracle_text,
              k.colors AS c_colors, k.color_identity AS c_color_identity,
              k.rarity AS c_rarity, k.image_uri AS c_image_uri
       FROM deck_cards dc
       JOIN cards k ON k.id = dc.card_id
       WHERE dc.deck_id = ?
       ORDER BY k.cmc, k.name`,
    )
    .all(deckId) as DeckCardJoinRow[];
  return rows.map((row) => ({
    cardId: row.card_id,
    quantity: row.quantity,
    ownedQuantity: row.owned_quantity,
    card: joinRowToCard(row),
  }));
}
