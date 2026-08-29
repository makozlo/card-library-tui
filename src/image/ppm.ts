/** A decoded binary PPM (P6) image: width/height plus raw RGB triplets. */
export interface Ppm {
  width: number;
  height: number;
  /** RGB triplets, row-major, length === width * height * 3. */
  pixels: Uint8Array;
}

const HASH = "#".charCodeAt(0);

function isWhitespace(byte: number): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d;
}

/**
 * Parses a binary PPM (P6) buffer, as produced by `convert … PPM:-`.
 * Scales samples to 0-255 if the source used a non-byte maxval.
 */
export function parsePpm(data: Uint8Array): Ppm {
  let offset = 0;

  function readToken(): string {
    for (;;) {
      while (offset < data.length && isWhitespace(data[offset]!)) offset++;
      if (data[offset] === HASH) {
        while (offset < data.length && data[offset] !== 0x0a) offset++;
        continue;
      }
      break;
    }
    const start = offset;
    while (offset < data.length && !isWhitespace(data[offset]!)) offset++;
    if (offset === start)
      throw new Error("Malformed PPM: unexpected end of header");
    return String.fromCharCode(...data.subarray(start, offset));
  }

  const magic = readToken();
  if (magic !== "P6") {
    throw new Error(
      `Unsupported image data from ImageMagick (expected PPM P6, got "${magic}")`,
    );
  }
  const width = Number.parseInt(readToken(), 10);
  const height = Number.parseInt(readToken(), 10);
  const maxval = Number.parseInt(readToken(), 10);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new Error("Malformed PPM: invalid dimensions");
  }
  if (!Number.isFinite(maxval) || maxval <= 0 || maxval > 65535) {
    throw new Error("Malformed PPM: invalid maxval");
  }
  // Exactly one whitespace byte separates the header from the binary body.
  offset += 1;

  const sampleBytes = maxval > 255 ? 2 : 1;
  const bodyLength = width * height * 3 * sampleBytes;
  const body = data.subarray(offset, offset + bodyLength);
  if (body.length < bodyLength) {
    throw new Error("Malformed PPM: truncated pixel data");
  }

  if (sampleBytes === 1 && maxval === 255) {
    return { width, height, pixels: body };
  }

  const pixels = new Uint8Array(width * height * 3);
  const scale = 255 / maxval;
  for (let i = 0; i < pixels.length; i++) {
    const sample =
      sampleBytes === 2 ? (body[i * 2]! << 8) | body[i * 2 + 1]! : body[i]!;
    pixels[i] = Math.round(sample * scale);
  }
  return { width, height, pixels };
}
