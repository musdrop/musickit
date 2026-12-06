/**
 * Type declarations for superdough 1.4.0.
 *
 * superdough ships no types. This covers the public surface MusicKit uses,
 * verified in Phase 0. Notably, `audioBuffers` is NOT exported, which is why
 * MusicKit registers its own sampler (see @musickit/audio/samples.ts).
 */

declare module 'superdough' {
  /** A triggerable sound. `time` and `duration` are absolute seconds. */
  export type SoundTrigger = (
    time: number,
    value: Record<string, unknown>,
    onended?: () => void,
  ) => void;

  export interface SoundData {
    onTrigger: SoundTrigger;
    data?: Record<string, unknown>;
  }

  /**
   * Schedule one sound.
   *
   * @param value hap parameters (`s`, `note`, `gain`, `pan`, `lpf`, `room`, …)
   * @param time absolute time in the current AudioContext, in seconds
   * @param duration note length in seconds
   */
  export function superdough(
    value: Record<string, unknown>,
    time: number,
    duration: number,
    onended?: () => void,
  ): void;

  export function registerSound(
    key: string,
    onTrigger: SoundTrigger,
    data?: Record<string, unknown>,
  ): void;

  /** Register the built-in synth voices (sine, triangle, sawtooth, …). */
  export function registerSynthSounds(): void;

  /** Bind superdough to a context. Call before scheduling anything. */
  export function setAudioContext(context: BaseAudioContext): BaseAudioContext;

  /** Create and bind a new realtime AudioContext (browser only). */
  export function setDefaultAudioContext(): AudioContext;

  export function getAudioContext(): BaseAudioContext;

  export function getAudioContextCurrentTime(): number;

  /** nanostores map of registered sounds. */
  export const soundMap: {
    get(): Record<string, SoundData>;
    setKey(key: string, value: SoundData): void;
  };

  export function setMaxPolyphony(count: number): void;
  export function applyGainCurve(value: number): number;

  /** Not exported by superdough — included so the absence is explicit. */
  // export const audioBuffers: Map<string, AudioBuffer>;
}
