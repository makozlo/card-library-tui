import { test, expect, mock } from "bun:test";
import { ScryfallClient, NotFoundError, RateLimitedError, ScryfallError } from "./client.ts";

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function makeClient(fetchFn: typeof fetch, extra: Record<string, unknown> = {}) {
  let clock = 1000;
  const sleeps: number[] = [];
  const client = new ScryfallClient({
    fetch: fetchFn,
    now: () => clock,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      clock += ms;
    },
    minIntervalMs: 100,
    ...extra,
  });
  return { client, sleeps, advance: (ms: number) => (clock += ms) };
}

test("sends required User-Agent and Accept headers", async () => {
  const fetchFn = mock(async () => okResponse({ ok: true }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/cards/named?exact=x");
  const init = fetchFn.mock.calls[0]![1] as RequestInit;
  const headers = init.headers as Record<string, string>;
  expect(headers["User-Agent"]).toBe("card-library-tui/0.1");
  expect(headers["Accept"]).toBe("application/json");
});

test("prepends the base URL", async () => {
  const fetchFn = mock(async () => okResponse({ ok: true }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/cards/search?q=bolt");
  expect(fetchFn.mock.calls[0]![0]).toBe("https://api.scryfall.com/cards/search?q=bolt");
});

test("throttles: the second back-to-back request waits minIntervalMs", async () => {
  const fetchFn = mock(async () => okResponse({ ok: true }));
  const { client, sleeps } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/a");
  await client.request("/b");
  expect(sleeps).toEqual([100]);
});

test("maps 404 to NotFoundError", async () => {
  const fetchFn = mock(async () => new Response("{}", { status: 404 }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await expect(client.request("/missing")).rejects.toBeInstanceOf(NotFoundError);
});

test("retries once on 429 then throws RateLimitedError", async () => {
  const fetchFn = mock(async () => new Response("{}", { status: 429 }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await expect(client.request("/busy")).rejects.toBeInstanceOf(RateLimitedError);
  expect(fetchFn.mock.calls.length).toBe(2); // original + one retry
});

test("maps other non-2xx to ScryfallError with status", async () => {
  const fetchFn = mock(async () => new Response("{}", { status: 500 }));
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  const err = (await client.request("/boom").catch((e) => e)) as ScryfallError;
  expect(err).toBeInstanceOf(ScryfallError);
  expect(err.status).toBe(500);
});
