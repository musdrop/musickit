/**
 * Content hashing for revisions and asset identity.
 *
 * Uses node:crypto when available (CLI / Studio dev server) and falls back to
 * an FNV-1a implementation for browser-only contexts.
 */

import { createHash } from 'node:crypto';

/** Full sha256 hex digest. */
export function sha256(input: string | Uint8Array): string {
  const hash = createHash('sha256');
  hash.update(input);
  return hash.digest('hex');
}

/** Short (16-char) sha256 prefix, used for revision ids. */
export function sha256Short(input: string | Uint8Array): string {
  return sha256(input).slice(0, 16);
}

/**
 * Non-cryptographic fallback hash.
 *
 * Only for environments without node:crypto. Never use for asset integrity.
 */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
