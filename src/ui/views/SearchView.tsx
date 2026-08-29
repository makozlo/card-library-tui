import { useEffect, useRef, useState } from "react";
import type { Database } from "bun:sqlite";
import type { StyledText } from "@opentui/core";
import { useKeyboard } from "@opentui/react";
import type { ScryfallClient } from "../../scryfall/client.ts";
import type { Card } from "../../types.ts";
import { searchAndCache } from "../../services/cards.ts";
import { addToCollection } from "../../db/collection.ts";
import { listDecks, addCardToDeck, createDeck } from "../../db/decks.ts";
import { renderCardImage } from "../../image/card-image.ts";
import { searchLine } from "../format.ts";

export interface ViewProps {
  db: Database;
  client: ScryfallClient;
  setStatus: (message: string) => void;
}

// Bounding box (in pixels) the preview image is resized to fit inside. Each
// text row shows two pixel rows (see half-block.ts), so this caps out at 30
// text rows tall.
const PREVIEW_PIXEL_WIDTH = 40;
const PREVIEW_PIXEL_HEIGHT = 60;

export function SearchView({ db, client, setStatus }: ViewProps) {
  const [results, setResults] = useState<Card[]>([]);
  const [selected, setSelected] = useState(0);
  // "search" = typing in the input; "results" = navigating the results list.
  const [mode, setMode] = useState<"search" | "results">("search");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [preview, setPreview] = useState<StyledText | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewCache = useRef(new Map<string, StyledText>());
  const previewRequest = useRef(0);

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
          `${cards.length} results — a add · f foil · d to deck · i image · esc back`,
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

  // Loads (and caches per card id) the preview image whenever the panel is
  // open and the selected card changes. Guarded by a request counter so a
  // slow fetch for a card the user has since navigated away from can't
  // overwrite a newer one.
  useEffect(() => {
    if (!previewOpen) return;
    const card = results[selected];
    if (!card) return;

    const cached = previewCache.current.get(card.id);
    if (cached) {
      setPreview(cached);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    const requestId = ++previewRequest.current;
    setPreview(null);
    setPreviewError(null);
    setPreviewLoading(true);
    renderCardImage(card, {
      pixelWidth: PREVIEW_PIXEL_WIDTH,
      pixelHeight: PREVIEW_PIXEL_HEIGHT,
    })
      .then((styled) => {
        if (previewRequest.current !== requestId) return;
        previewCache.current.set(card.id, styled);
        setPreview(styled);
        setPreviewLoading(false);
      })
      .catch((err) => {
        if (previewRequest.current !== requestId) return;
        setPreviewError((err as Error).message);
        setPreviewLoading(false);
      });
  }, [previewOpen, selected, results]);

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
    else if (key.name === "i") setPreviewOpen((open) => !open);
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
      <box flexGrow={1} marginTop={1} flexDirection="row">
        <select
          flexGrow={1}
          options={options}
          focused={mode === "results"}
          onChange={(index: number) => setSelected(index)}
        />
        {previewOpen && (
          <box
            width={PREVIEW_PIXEL_WIDTH + 2}
            marginLeft={1}
            border
            borderStyle="single"
            padding={1}
            flexDirection="column"
          >
            {previewLoading && <text fg="#8899aa">Loading image…</text>}
            {previewError && <text fg="#ff8888">{previewError}</text>}
            {preview && !previewLoading && !previewError && (
              <text content={preview} />
            )}
          </box>
        )}
      </box>
    </box>
  );
}
