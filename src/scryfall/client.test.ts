import { test, expect, mock } from "bun:test";
import {
  ScryfallClient,
  NotFoundError,
  RateLimitedError,
  ScryfallError,
} from "./client.ts";

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function makeClient(
  fetchFn: typeof fetch,
  extra: Record<string, unknown> = {},
) {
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
  const fetchFn = mock(async (_url: string, _init?: RequestInit) =>
    okResponse({ ok: true }),
  );
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/cards/named?exact=x");
  const init = fetchFn.mock.calls[0]![1] as RequestInit;
  const headers = init.headers as Record<string, string>;
  expect(headers["User-Agent"]).toBe("card-library-tui/0.1");
  expect(headers["Accept"]).toBe("application/json");
});

test("prepends the base URL", async () => {
  const fetchFn = mock(async (_url: string, _init?: RequestInit) =>
    okResponse({ ok: true }),
  );
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/cards/search?q=bolt");
  expect(fetchFn.mock.calls[0]![0]).toBe(
    "https://api.scryfall.com/cards/search?q=bolt",
  );
});

test("throttles: the second back-to-back request waits minIntervalMs", async () => {
  const fetchFn = mock(async (_url: string, _init?: RequestInit) =>
    okResponse({ ok: true }),
  );
  const { client, sleeps } = makeClient(fetchFn as unknown as typeof fetch);
  await client.request("/a");
  await client.request("/b");
  expect(sleeps).toEqual([100]);
});

test("maps 404 to NotFoundError", async () => {
  const fetchFn = mock(
    async (_url: string, _init?: RequestInit) =>
      new Response("{}", { status: 404 }),
  );
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await expect(client.request("/missing")).rejects.toBeInstanceOf(
    NotFoundError,
  );
});

test("retries once on 429 then throws RateLimitedError", async () => {
  const fetchFn = mock(
    async (_url: string, _init?: RequestInit) =>
      new Response("{}", { status: 429 }),
  );
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  await expect(client.request("/busy")).rejects.toBeInstanceOf(
    RateLimitedError,
  );
  expect(fetchFn.mock.calls.length).toBe(2); // original + one retry
});

test("maps other non-2xx to ScryfallError with status", async () => {
  const fetchFn = mock(
    async (_url: string, _init?: RequestInit) =>
      new Response("{}", { status: 500 }),
  );
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  const err = (await client.request("/boom").catch((e) => e)) as ScryfallError;
  expect(err).toBeInstanceOf(ScryfallError);
  expect(err.status).toBe(500);
});

test("keeps >= minIntervalMs between real fetches under concurrent callers with a retry", async () => {
  let clock = 1000;
  const dispatchTimes: number[] = [];
  let calls = 0;
  const fetchFn = mock(async (_url: string, _init?: RequestInit) => {
    dispatchTimes.push(clock);
    calls += 1;
    return calls === 1
      ? new Response("{}", { status: 429 })
      : okResponse({ ok: true });
  });
  const client = new ScryfallClient({
    fetch: fetchFn as unknown as typeof fetch,
    now: () => clock,
    sleep: async (ms: number) => {
      clock += ms;
    },
    minIntervalMs: 100,
  });
  await Promise.all([client.request("/a"), client.request("/b")]);
  expect(dispatchTimes.length).toBe(3); // A attempt1 (429) + A attempt2 (200) + B (200)
  for (let i = 1; i < dispatchTimes.length; i += 1) {
    expect(dispatchTimes[i]! - dispatchTimes[i - 1]!).toBeGreaterThanOrEqual(
      100,
    );
  }
});

test("retries a 429 then returns the parsed body on success", async () => {
  let n = 0;
  const fetchFn = mock(async (_url: string, _init?: RequestInit) =>
    (n += 1) === 1
      ? new Response("{}", { status: 429 })
      : okResponse({ ok: true }),
  );
  const { client } = makeClient(fetchFn as unknown as typeof fetch);
  const body = await client.request<{ ok: boolean }>("/retry");
  expect(body).toEqual({ ok: true });
  expect(fetchFn.mock.calls.length).toBe(2);
});
