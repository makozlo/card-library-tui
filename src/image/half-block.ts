import { RGBA, StyledText } from "@opentui/core";
import type { TextChunk } from "@opentui/core";
import type { Ppm } from "./ppm.ts";

/**
 * Renders pixels as a grid of "▀" (upper half block) characters, one per
 * terminal cell: the glyph's foreground paints the top source pixel and its
 * background paints the one below, so each text row carries two pixel rows.
 * This needs no terminal image protocol — it's plain 24-bit colored text.
 */
export function ppmToStyledText(ppm: Ppm): StyledText {
  const { width, height, pixels } = ppm;
  const textRows = Math.ceil(height / 2);
  const chunks: TextChunk[] = [];

  for (let row = 0; row < textRows; row++) {
    const topY = row * 2;
    const bottomY = topY + 1;
    for (let x = 0; x < width; x++) {
      const top = pixelAt(pixels, width, x, topY);
      const bottom =
        bottomY < height ? pixelAt(pixels, width, x, bottomY) : top;
      chunks.push({
        __isChunk: true,
        text: "▀",
        fg: RGBA.fromInts(top[0], top[1], top[2]),
        bg: RGBA.fromInts(bottom[0], bottom[1], bottom[2]),
      });
    }
    if (row < textRows - 1) {
      chunks.push({ __isChunk: true, text: "\n" });
    }
  }

  return new StyledText(chunks);
}

function pixelAt(
  pixels: Uint8Array,
  width: number,
  x: number,
  y: number,
): readonly [number, number, number] {
  const i = (y * width + x) * 3;
  return [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
}
