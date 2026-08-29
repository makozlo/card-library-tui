import { useEffect, useState } from "react";
import { useKeyboard } from "@opentui/react";
import type { ViewProps } from "./SearchView.tsx";
import type { CollectionEntry } from "../../types.ts";
import {
  listCollection,
  setCollectionQuantity,
  removeFromCollection,
} from "../../db/collection.ts";
import { collectionLine } from "../format.ts";

export function CollectionView({ db, setStatus }: ViewProps) {
  const [entries, setEntries] = useState<CollectionEntry[]>([]);
  const [selected, setSelected] = useState(0);

  function refresh() {
    setEntries(listCollection(db));
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useKeyboard((key) => {
    const entry = entries[selected];
    if (!entry) return;
    // Punctuation is matched on `sequence` (the decoded character); `x` is a
    // letter so `name` is reliable. The focused <select> handles arrows itself.
    if (key.sequence === "+" || key.sequence === "=") {
      setCollectionQuantity(db, entry.cardId, entry.foil, entry.quantity + 1);
      setStatus(`${entry.card.name}: ${entry.quantity + 1}`);
      refresh();
    } else if (key.sequence === "-") {
      setCollectionQuantity(db, entry.cardId, entry.foil, entry.quantity - 1);
      setStatus(`${entry.card.name}: ${entry.quantity - 1}`);
      refresh();
    } else if (key.name === "x") {
      removeFromCollection(db, entry.cardId, entry.foil);
      setStatus(`Removed ${entry.card.name}`);
      refresh();
    }
  });

  if (entries.length === 0) {
    return (
      <box padding={1}>
        <text fg="#8899aa">No cards yet. Add some from the Search tab.</text>
      </box>
    );
  }

  const options = entries.map((entry) => ({
    name: collectionLine(entry),
    description: entry.card.typeLine,
    value: `${entry.cardId}:${entry.foil}`,
  }));

  return (
    <box flexGrow={1} padding={1}>
      <select
        flexGrow={1}
        options={options}
        focused
        onChange={(index: number) => setSelected(index)}
      />
    </box>
  );
}
