import type { Database } from "bun:sqlite";
import type { ScryfallClient } from "../../scryfall/client.ts";

export interface ViewProps {
  db: Database;
  client: ScryfallClient;
  setStatus: (message: string) => void;
}

export function SearchView(_props: ViewProps) {
  return (
    <box padding={1}>
      <text>Search — coming in Task 11</text>
    </box>
  );
}
