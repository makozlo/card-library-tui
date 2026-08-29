import { test, expect } from "bun:test";
import { ppmToStyledText } from "./half-block.ts";
import type { Ppm } from "./ppm.ts";

test("pairs pixel rows into half-block chunks", () => {
  // 1x4 image: red, green, blue, white — two text rows of one chunk each.
  const ppm: Ppm = {
    width: 1,
    height: 4,
    pixels: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]),
  };

  const styled = ppmToStyledText(ppm);
  const texts = styled.chunks.map((c) => c.text);
  expect(texts).toEqual(["▀", "\n", "▀"]);

  const [top, , bottom] = styled.chunks;
  expect(top!.fg!.toInts()).toEqual([255, 0, 0, 255]);
  expect(top!.bg!.toInts()).toEqual([0, 255, 0, 255]);
  expect(bottom!.fg!.toInts()).toEqual([0, 0, 255, 255]);
  expect(bottom!.bg!.toInts()).toEqual([255, 255, 255, 255]);
});

test("repeats the last pixel row when height is odd", () => {
  const ppm: Ppm = {
    width: 1,
    height: 1,
    pixels: new Uint8Array([10, 20, 30]),
  };

  const styled = ppmToStyledText(ppm);
  expect(styled.chunks).toHaveLength(1);
  expect(styled.chunks[0]!.fg!.toInts()).toEqual([10, 20, 30, 255]);
  expect(styled.chunks[0]!.bg!.toInts()).toEqual([10, 20, 30, 255]);
});
