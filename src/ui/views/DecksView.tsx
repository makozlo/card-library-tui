import { useEffect, useState } from "react";
import { TextAttributes } from "@opentui/core";
import { useKeyboard } from "@opentui/react";
import type { ViewProps } from "./SearchView.tsx";
import type { Deck, DeckCard } from "../../types.ts";
import {
  listDecks,
  createDeck,
  getDeckCards,
  setDeckCardQuantity,
} from "../../db/decks.ts";
import { computeDeckSummary } from "../../services/deck-stats.ts";
import { deckCardLine, summaryLine } from "../format.ts";

export function DecksView({ db, setStatus }: ViewProps) {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [openDeck, setOpenDeck] = useState<Deck | null>(null);
  const [cards, setCards] = useState<DeckCard[]>([]);
  const [selectedCard, setSelectedCard] = useState(0);

  function refreshDecks() {
    setDecks(listDecks(db));
  }

  function refreshCards(deck: Deck) {
    setCards(getDeckCards(db, deck.id));
  }

  function openDeckAt(index: number) {
    const deck = decks[index];
    if (!deck) return;
    setOpenDeck(deck);
    setSelectedCard(0);
    refreshCards(deck);
  }

  useEffect(() => {
    refreshDecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useKeyboard((key) => {
    if (openDeck === null) {
      // List mode: `n` creates a deck; opening is the list's onSelect (Enter).
      if (key.name === "n") {
        const deck = createDeck(db, `Deck ${decks.length + 1}`);
        setStatus(`Created "${deck.name}"`);
        refreshDecks();
      }
      return;
    }
    // Detail mode
    if (key.name === "escape") {
      setOpenDeck(null);
      refreshDecks();
      return;
    }
    const card = cards[selectedCard];
    if (!card) return;
    if (key.sequence === "+" || key.sequence === "=") {
      setDeckCardQuantity(db, openDeck.id, card.cardId, card.quantity + 1);
      refreshCards(openDeck);
    } else if (key.sequence === "-") {
      setDeckCardQuantity(db, openDeck.id, card.cardId, card.quantity - 1);
      refreshCards(openDeck);
    }
  });

  if (openDeck === null) {
    if (decks.length === 0) {
      return (
        <box padding={1}>
          <text fg="#8899aa">No decks yet. Press n to create one.</text>
        </box>
      );
    }
    const options = decks.map((deck) => ({
      name: deck.name,
      description: "",
      value: String(deck.id),
    }));
    return (
      <box flexGrow={1} padding={1}>
        <select
          flexGrow={1}
          options={options}
          focused
          onSelect={(i: number) => openDeckAt(i)}
        />
      </box>
    );
  }

  const summary = computeDeckSummary(cards);
  const cardOptions = cards.map((entry) => ({
    name: deckCardLine(entry),
    description: "",
    value: entry.cardId,
  }));

  return (
    <box flexDirection="column" flexGrow={1} padding={1}>
      <text attributes={TextAttributes.BOLD}>{openDeck.name}</text>
      <text fg="#8899aa">{summaryLine(summary)}</text>
      <box flexGrow={1} marginTop={1}>
        {cards.length === 0 ? (
          <text fg="#8899aa">
            Empty deck. Add cards from the Search tab (press d on a result).
          </text>
        ) : (
          <select
            flexGrow={1}
            options={cardOptions}
            focused
            onChange={(i: number) => setSelectedCard(i)}
          />
        )}
      </box>
      <text fg="#8899aa">esc: back +/-: quantity</text>
    </box>
  );
}
