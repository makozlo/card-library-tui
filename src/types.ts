/** A single Magic card printing, as stored in our cache and used across the app. */
export interface Card {
  /** Scryfall card id (unique per printing). */
  id: string;
  /** Stable identity shared across all printings of the same card. */
  oracleId: string;
  name: string;
  /** Set code, lowercase as Scryfall returns it (e.g. "2xm"). */
  setCode: string;
  setName: string;
  collectorNumber: string;
  /** e.g. "{1}{R}". Empty string for lands/cards without a cost. */
  manaCost: string;
  /** Converted mana cost / mana value. */
  cmc: number;
  typeLine: string;
  oracleText: string;
  /** Colors of the card face, e.g. ["R"]. */
  colors: string[];
  /** Color identity (used for deck color breakdown), e.g. ["R", "G"]. */
  colorIdentity: string[];
  rarity: string;
  /** Normal-size image URL, or null if unavailable. */
  imageUri: string | null;
}

/** One row of the collection: a specific printing, foil or not, with a quantity. */
export interface CollectionEntry {
  cardId: string;
  foil: boolean;
  quantity: number;
  card: Card;
}

export interface Deck {
  id: number;
  name: string;
  createdAt: number;
}

/** A card in a deck, annotated with how many the user owns (across all printings). */
export interface DeckCard {
  cardId: string;
  quantity: number;
  ownedQuantity: number;
  card: Card;
}
