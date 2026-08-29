import { mock } from "bun:test";
import { testRender } from "@opentui/react/test-utils";
import type { ReactNode } from "react";
import { createDatabase } from "../../db/database.ts";
import { ScryfallClient } from "../../scryfall/client.ts";
import type { Card } from "../../types.ts";
import type { ScryfallCard } from "../../scryfall/types.ts";

/** A stand-in card; override any field the test cares about. */
export function testCard(overrides: Partial<Card> = {}): Card {
  return {
    id: "id-1",
    oracleId: "oracle-1",
    name: "Lightning Bolt",
    setCode: "2xm",
    setName: "Double Masters",
    collectorNumber: "129",
    manaCost: "{R}",
    cmc: 1,
    typeLine: "Instant",
    oracleText: "Lightning Bolt deals 3 damage to any target.",
    colors: ["R"],
    colorIdentity: ["R"],
    rarity: "uncommon",
    imageUri: null,
    ...overrides,
  };
}

/** The Scryfall JSON shape for `testCard`-like data. */
export function rawCard(overrides: Partial<ScryfallCard> = {}): ScryfallCard {
  return {
    id: "id-1",
    oracle_id: "oracle-1",
    name: "Lightning Bolt",
    set: "2xm",
    set_name: "Double Masters",
    collector_number: "129",
    mana_cost: "{R}",
    cmc: 1,
    type_line: "Instant",
    oracle_text: "Lightning Bolt deals 3 damage to any target.",
    colors: ["R"],
    color_identity: ["R"],
    rarity: "uncommon",
    ...overrides,
  } as ScryfallCard;
}

/** A ScryfallClient whose every request resolves to `cards`, without network or delay. */
export function stubClient(cards: ScryfallCard[]): ScryfallClient {
  const fetchFn = mock(
    async () =>
      new Response(
        JSON.stringify({ object: "list", data: cards, has_more: false }),
        { status: 200 },
      ),
  );
  return new ScryfallClient({
    fetch: fetchFn as unknown as typeof fetch,
    sleep: async () => {},
  });
}

export const testDatabase = () => createDatabase(":memory:");

const MAX_SETTLE_ATTEMPTS = 50;

/** Yield the event loop so React can commit, then run a render pass. */
async function settle(flush: () => Promise<void>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 1));
  try {
    await flush();
  } catch {
    // waitForVisualIdle throws if frames are still churning; the caller polls
    // again, so a busy pass is not an error here.
  }
}

export interface ViewHarness {
  /** The rendered terminal as plain text — what the user would actually see. */
  frame: () => string;
  mockInput: Awaited<ReturnType<typeof testRender>>["mockInput"];
  /** Poll the frame until `text` is painted, then let the caller assert on it. */
  waitForText: (text: string) => Promise<void>;
  /** Poll the frame until `text` is no longer painted. */
  waitForTextGone: (text: string) => Promise<void>;
  destroy: () => void;
}

/**
 * Render a view into an in-memory terminal so tests can assert on the painted
 * characters. Frame text is the only honest check that a renderable is visible:
 * React state can be correct while a zero-height layout paints nothing.
 */
export async function renderView(
  node: ReactNode,
  { width = 80, height = 24 } = {},
): Promise<ViewHarness> {
  const { mockInput, flush, captureCharFrame, renderer } = await testRender(
    node,
    { width, height },
  );
  await settle(flush);
  return {
    frame: captureCharFrame,
    mockInput,
    waitForText: async (text) => {
      // Poll rather than sleep a fixed amount: returns as soon as the text is
      // painted, and gives up quietly so the caller's expect() reports the
      // mismatch with the actual frame. `flush()` alone is not enough — it only
      // drains microtasks, while React commits state updates on a macrotask.
      for (let attempt = 0; attempt < MAX_SETTLE_ATTEMPTS; attempt++) {
        if (captureCharFrame().includes(text)) return;
        await settle(flush);
      }
    },
    waitForTextGone: async (text) => {
      for (let attempt = 0; attempt < MAX_SETTLE_ATTEMPTS; attempt++) {
        if (!captureCharFrame().includes(text)) return;
        await settle(flush);
      }
    },
    destroy: () => renderer.destroy(),
  };
}
