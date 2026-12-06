/**
 * @musickit/strudel — Strudel pattern adapter and Render Plan compiler.
 */

export * from './init.ts';
export * from './adapter.ts';
export * from './compile.ts';
export * from './hash.ts';
export * from './seed.ts';

/**
 * Re-export the Strudel authoring surface so project code has a single import
 * (`@musickit/strudel`) instead of reaching into the engine directly.
 */
export {
  note,
  s,
  sound,
  n,
  stack,
  cat,
  slowcat,
  silence,
  pure,
  arrange,
  seq,
  sequence,
  rand,
  irand,
  choose,
  euclid,
  signal,
} from '@strudel/core';

export type { Pattern, Hap } from '@strudel/core';
