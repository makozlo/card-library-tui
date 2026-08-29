import type { StyledText } from "@opentui/core";
import type { Card } from "../types.ts";
import { parsePpm } from "./ppm.ts";
import { ppmToStyledText } from "./half-block.ts";
import { runMagick, type MagickRunner } from "./magick.ts";

export interface CardImageOptions {
  /** Bounding box the image is resized to fit inside, in pixels/columns. */
  pixelWidth: number;
  pixelHeight: number;
  fetch?: typeof fetch;
  runMagick?: MagickRunner;
}

/** Downloads a card's image and renders it as terminal-displayable StyledText. */
export async function renderCardImage(
  card: Card,
  options: CardImageOptions,
): Promise<StyledText> {
  if (!card.imageUri) throw new Error("No image available for this card");

  const fetchFn = options.fetch ?? fetch;
  const magick = options.runMagick ?? runMagick;

  const res = await fetchFn(card.imageUri);
  if (!res.ok) {
    throw new Error(`Failed to download card image (${res.status})`);
  }
  const imageBytes = new Uint8Array(await res.arrayBuffer());

  const ppmBytes = await magick(imageBytes, [
    "-",
    "-resize",
    `${options.pixelWidth}x${options.pixelHeight}`,
    "-depth",
    "8",
    "PPM:-",
  ]);

  return ppmToStyledText(parsePpm(ppmBytes));
}
