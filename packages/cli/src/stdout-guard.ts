/**
 * stdout protection for `--json` mode.
 *
 * Problem (verified): Strudel prints a decorative banner with `console.log`,
 * which goes to STDOUT. A single stray line breaks `JSON.parse` for any agent
 * piping our output. Rather than rely on every dependency behaving, we capture
 * and redirect stray stdout writes to stderr for the duration of the command.
 *
 * This is deliberately narrow: we only tee `console.log`/`console.info`, and we
 * restore the originals afterwards.
 */

let active = false;
let originalLog: typeof console.log | undefined;
let originalInfo: typeof console.info | undefined;

export function captureStrayStdout(): void {
  if (active) return;
  originalLog = console.log;
  originalInfo = console.info;

  const redirect = (...args: unknown[]) => {
    process.stderr.write(
      `${args.map((a) => (typeof a === 'string' ? a : safeStringify(a))).join(' ')}\n`,
    );
  };

  console.log = redirect;
  console.info = redirect;
  active = true;
}

export function releaseStrayStdout(): void {
  if (!active) return;
  if (originalLog) console.log = originalLog;
  if (originalInfo) console.info = originalInfo;
  active = false;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
