import type { Card, CollectionEntry, DeckCard } from "../types.ts";
import type { DeckSummary } from "../services/deck-stats.ts";

export function ownershipLabel(ownedQuantity: number, needed: number): string {
  return ownedQuantity >= needed ? "✓" : `⚠ need ${needed - ownedQuantity}`;
}

export function collectionLine(entry: CollectionEntry): string {
  const foil = entry.foil ? " •foil" : "";
  return `${entry.quantity}x ${entry.card.name} (${entry.card.setCode.toUpperCase()})${foil}`;
}

export function searchLine(card: Card): string {
  const cost = card.manaCost || "—";
  return `${card.name}  ${cost}  ${card.typeLine}  (${card.setCode.toUpperCase()})`;
}

export function deckCardLine(entry: DeckCard): string {
  const label = ownershipLabel(entry.ownedQuantity, entry.quantity);
  return `${entry.quantity}x ${entry.card.name} (${entry.card.setCode.toUpperCase()})  ${label}`;
}

export function summaryLine(summary: DeckSummary): string {
  const colors = Object.entries(summary.colorCounts)
    .map(([color, count]) => `${color}${count}`)
    .join(" ");
  return `${summary.totalCards} cards · owned ${summary.ownedCards} / missing ${summary.missingCards} · ${colors}`;
}
