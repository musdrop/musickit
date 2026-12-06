#!/usr/bin/env node
/**
 * musickit CLI launcher.
 *
 * Resolution order:
 *   1. dist/index.js  — the published build (what npm consumers get)
 *   2. src/index.ts   — development, when running from the repo without a build
 *
 * The stdout guard is installed BEFORE the import, because Strudel prints a
 * decorative banner with `console.log` at import time. In `--json` mode a single
 * stray line on stdout makes the output unparseable for an agent.
 *
 * Node 22+ strips TypeScript natively, so the src/ fallback needs no build step.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

if (process.argv.includes('--json')) {
  const redirect = (...args) => {
    process.stderr.write(
      `${args.map((a) => (typeof a === 'string' ? a : safeStringify(a))).join(' ')}\n`,
    );
  };
  console.log = redirect;
  console.info = redirect;
}

function safeStringify(value) {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

const candidates = [join(here, '..', 'dist', 'index.js'), join(here, '..', 'src', 'index.ts')];
const entry = candidates.find((candidate) => existsSync(candidate));

if (!entry) {
  process.stderr.write(
    `musickit: cannot find the CLI entry point. Looked in:\n  ${candidates.join('\n  ')}\n` +
      'If you are running from source, run `pnpm build` first.\n',
  );
  process.exit(1);
}

const { run } = await import(pathToFileURL(entry).href);
await run(process.argv);
