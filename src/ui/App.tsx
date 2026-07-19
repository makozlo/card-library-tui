import { useState } from "react";
import type { Database } from "bun:sqlite";
import { useKeyboard } from "@opentui/react";
import type { ScryfallClient } from "../scryfall/client.ts";
import { TabBar, TABS, type TabId } from "./components/TabBar.tsx";
import { StatusBar } from "./components/StatusBar.tsx";
import { SearchView } from "./views/SearchView.tsx";
import { CollectionView } from "./views/CollectionView.tsx";
import { DecksView } from "./views/DecksView.tsx";

export function App({ db, client }: { db: Database; client: ScryfallClient }) {
  const [tabIndex, setTabIndex] = useState(0);
  const [status, setStatus] = useState("");
  const tab: TabId = TABS[tabIndex]!.id;

  // Global Tab cycles between views. Quitting is handled by exitOnCtrlC in the
  // renderer — no bare-letter quit key, since letters are consumed by inputs.
  useKeyboard((key) => {
    if (key.name === "tab") {
      setStatus("");
      setTabIndex((i) => (i + 1) % TABS.length);
    }
  });

  const viewProps = { db, client, setStatus };

  return (
    <box flexDirection="column" flexGrow={1}>
      <TabBar tab={tab} />
      <box flexGrow={1}>
        {tab === "collection" && <CollectionView {...viewProps} />}
        {tab === "decks" && <DecksView {...viewProps} />}
        {tab === "search" && <SearchView {...viewProps} />}
      </box>
      <StatusBar tab={tab} message={status} />
    </box>
  );
}
