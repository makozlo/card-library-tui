import { useState } from "react";
import type { Database } from "bun:sqlite";
import { useKeyboard } from "@opentui/react";
import type { ScryfallClient } from "../../scryfall/client.ts";
import type { Card } from "../../types.ts";
import { searchAndCache } from "../../services/cards.ts";
import { addToCollection } from "../../db/collection.ts";
import { listDecks, addCardToDeck, createDeck } from "../../db/decks.ts";
import { searchLine } from "../format.ts";

export interface ViewProps {
  db: Database;
  client: ScryfallClient;
  setStatus: (message: string) => void;
}

export function SearchView({ db, client, setStatus }: ViewProps) {
  const [results, setResults] = useState<Card[]>([]);
  const [selected, setSelected] = useState(0);
  // "search" = typing in the input; "results" = navigating the results list.
  const [mode, setMode] = useState<"search" | "results">("search");

  async function runSearch(query: string) {
    if (query.trim() === "") return;
    setStatus(`Searching "${query}"…`);
    try {
      const cards = await searchAndCache(db, client, query);
      setResults(cards);
      setSelected(0);
      if (cards.length === 0) {
        setStatus("No cards found");
      } else {
        setMode("results");
        setStatus(
          `${cards.length} results — a add · f foil · d to deck · esc back`,
        );
      }
    } catch (err) {
      setStatus(`Search failed: ${(err as Error).message}`);
    }
  }

  function addToOwned(card: Card, foil: boolean) {
    addToCollection(db, card.id, foil, 1);
    setStatus(`Added ${foil ? "foil " : ""}${card.name} to collection`);
  }

  function addToDeck(card: Card) {
    const decks = listDecks(db);
    const deck = decks[0] ?? createDeck(db, "My Deck");
    addCardToDeck(db, deck.id, card.id, 1);
    setStatus(`Added ${card.name} to deck "${deck.name}"`);
  }

  useKeyboard((key) => {
    // Only act while navigating results, so letters typed into the search
    // input are never intercepted by these shortcuts.
    if (mode !== "results") return;
    if (key.name === "escape") {
      setMode("search");
      return;
    }
    const card = results[selected];
    if (!card) return;
    if (key.name === "a") addToOwned(card, false);
    else if (key.name === "f") addToOwned(card, true);
    else if (key.name === "d") addToDeck(card);
  });

  const options = results.map((card) => ({
    name: searchLine(card),
    description: card.oracleText.slice(0, 60),
    value: card.id,
  }));

  return (
    <box flexDirection="column" flexGrow={1} padding={1}>
      <input
        placeholder="Search cards (type a name, press enter)…"
        focused={mode === "search"}
        // NOTE: `value` is intentionally untyped and guarded. @opentui/react's
        // InputProps.onSubmit intersects with the inherited Textarea
        // onSubmit(event: SubmitEvent), an unsatisfiable type for a
        // (value: string) handler; letting TS infer `string | SubmitEvent` and
        // narrowing with typeof keeps `tsc --noEmit` clean. Runtime no-op:
        // InputRenderable always emits its string value on Enter.
        onSubmit={(value) => {
          if (typeof value === "string") void runSearch(value);
        }}
      />
      <box flexGrow={1} marginTop={1}>
        <select
          flexGrow={1}
          options={options}
          focused={mode === "results"}
          onChange={(index: number) => setSelected(index)}
        />
      </box>
    </box>
  );
}
