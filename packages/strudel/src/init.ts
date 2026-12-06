/**
 * Strudel bootstrapping.
 *
 * Sanity check: mini-notation is NOT available unless a string parser is
 * installed. Without `setStringParser(mini)`, `note("c4 e4")` is treated as an
 * opaque literal rather than a parsed pattern. This one call is the entire
 * "transpiler dependency" the spec was concerned about (§8.1).
 */

import { setStringParser } from '@strudel/core';
import { mini } from '@strudel/mini';

let initialized = false;

/**
 * Install the mini-notation string parser. Idempotent and safe to call from
 * multiple packages.
 */
export function initStrudel(): void {
  if (initialized) return;
  setStringParser(mini);
  initialized = true;
}

export function isStrudelInitialized(): boolean {
  return initialized;
}
