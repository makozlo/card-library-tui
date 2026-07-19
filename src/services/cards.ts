import type { Database } from "bun:sqlite";
import type { Card } from "../types.ts";
import { upsertCard } from "../db/cards.ts";
import { ScryfallClient } from "../scryfall/client.ts";
import { getPrintings, searchCards } from "../scryfall/scryfall.ts";

async function cacheAll(db: Database, cards: Card[]): Promise<Card[]> {
  for (const card of cards) upsertCard(db, card);
  return cards;
}

export async function searchAndCache(
  db: Database,
  client: ScryfallClient,
  query: string,
): Promise<Card[]> {
  return cacheAll(db, await searchCards(client, query));
}

export async function getPrintingsAndCache(
  db: Database,
  client: ScryfallClient,
  name: string,
): Promise<Card[]> {
  return cacheAll(db, await getPrintings(client, name));
}
