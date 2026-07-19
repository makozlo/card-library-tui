import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { createDatabase } from "./db/database.ts";
import { ScryfallClient } from "./scryfall/client.ts";
import { App } from "./ui/App.tsx";

const dbPath = process.env.CARD_LIBRARY_DB ?? "card-library.db";
const db = createDatabase(dbPath);
const client = new ScryfallClient();

const renderer = await createCliRenderer({ exitOnCtrlC: true });
createRoot(renderer).render(<App db={db} client={client} />);
