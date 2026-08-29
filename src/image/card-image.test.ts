import { test, expect, mock } from "bun:test";
import { renderCardImage } from "./card-image.ts";
import { testCard } from "../ui/views/test-support.tsx";

const ppmFixture = new Uint8Array([
  ...new TextEncoder().encode("P6\n1 2\n255\n"),
  255,
  0,
  0,
  0,
  255,
  0,
]);

test("downloads the card image and renders it as StyledText", async () => {
  const fetchFn = mock(async () => new Response(new Uint8Array([1, 2, 3])));
  const runMagick = mock(async () => ppmFixture);

  const styled = await renderCardImage(
    testCard({ imageUri: "http://img/bolt.png" }),
    {
      pixelWidth: 10,
      pixelHeight: 10,
      fetch: fetchFn as unknown as typeof fetch,
      runMagick,
    },
  );

  expect(fetchFn).toHaveBeenCalledWith("http://img/bolt.png");
  expect(runMagick).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), [
    "-",
    "-resize",
    "10x10",
    "-depth",
    "8",
    "PPM:-",
  ]);
  expect(styled.chunks).toHaveLength(1);
  expect(styled.chunks[0]!.fg!.toInts()).toEqual([255, 0, 0, 255]);
});

test("throws when the card has no image", async () => {
  await expect(
    renderCardImage(testCard({ imageUri: null }), {
      pixelWidth: 10,
      pixelHeight: 10,
      fetch: mock() as unknown as typeof fetch,
      runMagick: mock(),
    }),
  ).rejects.toThrow(/no image/i);
});

test("throws when the image download fails", async () => {
  const fetchFn = mock(async () => new Response(null, { status: 404 }));
  await expect(
    renderCardImage(testCard({ imageUri: "http://img/missing.png" }), {
      pixelWidth: 10,
      pixelHeight: 10,
      fetch: fetchFn as unknown as typeof fetch,
      runMagick: mock(),
    }),
  ).rejects.toThrow(/404/);
});
