import type { TabId } from "./TabBar.tsx";

const HINTS: Record<TabId, string> = {
  collection: "↑/↓ move  +/- qty  x remove  Tab switch  ^C quit",
  decks: "↑/↓ move  n new  enter open  esc back  Tab switch  ^C quit",
  search:
    "type + enter to search  a add  f foil  d to deck  i image  esc back  ^C quit",
};

export function StatusBar({ tab, message }: { tab: TabId; message: string }) {
  return (
    <box
      border
      borderStyle="single"
      paddingLeft={1}
      paddingRight={1}
      height={3}
    >
      <text fg="#8899aa">{message || HINTS[tab]}</text>
    </box>
  );
}
