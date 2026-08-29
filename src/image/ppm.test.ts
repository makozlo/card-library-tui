import { test, expect } from "bun:test";
import { parsePpm } from "./ppm.ts";

function ppmBuffer(header: string, pixels: number[]): Uint8Array {
  const headerBytes = new TextEncoder().encode(header);
  return new Uint8Array([...headerBytes, ...pixels]);
}

test("parses a minimal binary PPM", () => {
  // 2x1 image: one red pixel, one blue pixel.
  const data = ppmBuffer("P6\n2 1\n255\n", [255, 0, 0, 0, 0, 255]);
  const ppm = parsePpm(data);
  expect(ppm.width).toBe(2);
  expect(ppm.height).toBe(1);
  expect(Array.from(ppm.pixels)).toEqual([255, 0, 0, 0, 0, 255]);
});

test("skips comments in the header", () => {
  const data = ppmBuffer("P6\n# a comment\n1 1\n255\n", [10, 20, 30]);
  const ppm = parsePpm(data);
  expect(ppm.width).toBe(1);
  expect(ppm.height).toBe(1);
  expect(Array.from(ppm.pixels)).toEqual([10, 20, 30]);
});

test("scales down a non-byte maxval", () => {
  const data = ppmBuffer("P6\n1 1\n15\n", [15, 0, 8]);
  const ppm = parsePpm(data);
  expect(Array.from(ppm.pixels)).toEqual([255, 0, 136]);
});

test("rejects a non-P6 magic number", () => {
  const data = ppmBuffer("P3\n1 1\n255\n", [1, 2, 3]);
  expect(() => parsePpm(data)).toThrow(/P6/);
});

test("rejects truncated pixel data", () => {
  const data = ppmBuffer("P6\n2 2\n255\n", [1, 2, 3]);
  expect(() => parsePpm(data)).toThrow(/truncated/i);
});
