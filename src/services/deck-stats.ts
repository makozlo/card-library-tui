import type { DeckCard } from "../types.ts";

export interface DeckSummary {
  totalCards: number;
  ownedCards: number;
  missingCards: number;
  /** Copies contributing to each color identity letter; "C" for colorless. */
  colorCounts: Record<string, number>;
  /** Copies at each integer mana value bucket. */
  manaCurve: Record<number, number>;
}

export function computeDeckSummary(cards: DeckCard[]): DeckSummary {
  const summary: DeckSummary = {
    totalCards: 0,
    ownedCards: 0,
    missingCards: 0,
    colorCounts: {},
    manaCurve: {},
  };

  for (const entry of cards) {
    const qty = entry.quantity;
    summary.totalCards += qty;
    summary.ownedCards += Math.min(qty, entry.ownedQuantity);
    summary.missingCards += Math.max(0, qty - entry.ownedQuantity);

    const colors =
      entry.card.colorIdentity.length > 0 ? entry.card.colorIdentity : ["C"];
    for (const color of colors) {
      summary.colorCounts[color] = (summary.colorCounts[color] ?? 0) + qty;
    }

    const bucket = Math.floor(entry.card.cmc);
    summary.manaCurve[bucket] = (summary.manaCurve[bucket] ?? 0) + qty;
  }

  return summary;
}
