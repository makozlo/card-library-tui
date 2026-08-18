import { TextAttributes } from "@opentui/core";

export type TabId = "collection" | "decks" | "search";

export const TABS: { id: TabId; label: string }[] = [
  { id: "collection", label: "Collection" },
  { id: "decks", label: "Decks" },
  { id: "search", label: "Search" },
];

export function TabBar({ tab }: { tab: TabId }) {
  return (
    <box
      flexDirection="row"
      gap={2}
      paddingLeft={1}
      paddingRight={1}
      height={3}
      border
      borderStyle="single"
    >
      {TABS.map(({ id, label }) =>
        id === tab ? (
          <text
            key={id}
            fg="#ffffff"
            attributes={TextAttributes.BOLD}
          >{`[${label}]`}</text>
        ) : (
          <text key={id} fg="#8899aa">{` ${label} `}</text>
        ),
      )}
    </box>
  );
}
