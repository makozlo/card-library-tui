/** Runs an ImageMagick conversion, feeding `input` bytes on stdin and returning stdout bytes. */
export type MagickRunner = (
  input: Uint8Array,
  args: string[],
) => Promise<Uint8Array>;

export class ImageMagickNotFoundError extends Error {
  constructor() {
    super(
      "ImageMagick not found. Install it (e.g. `apt install imagemagick` or " +
        "`brew install imagemagick`) to preview card images.",
    );
    this.name = "ImageMagickNotFoundError";
  }
}

/** Shells out to the system `convert` binary. Not covered by unit tests — see image/README notes. */
export const runMagick: MagickRunner = async (input, args) => {
  let proc: Bun.PipedSubprocess;
  try {
    proc = Bun.spawn(["convert", ...args], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch (err) {
    if ((err as { code?: string }).code === "ENOENT")
      throw new ImageMagickNotFoundError();
    throw err;
  }

  proc.stdin.write(input);
  proc.stdin.end();

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  if (exitCode !== 0) {
    throw new Error(`ImageMagick failed (exit ${exitCode}): ${stderr.trim()}`);
  }
  return new Uint8Array(stdout);
};
