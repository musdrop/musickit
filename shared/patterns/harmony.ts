/**
 * 和声工具。
 *
 * 这些函数返回 Strudel 能直接吃的 pattern，所以可以链式接 `.s()`、`.lpf()`
 * 之类的参数方法。它们不是新的音乐 DSL：只是在 mini-notation 之上少写一些
 * 重复字符串。
 */

import { note } from '@musickit/strudel';

/** 音名 + 和弦性质 → 和弦内音的 mini-notation 组合。 */
export type ChordQuality = 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4';

/** 半音偏移表，相对于根音。 */
const INTERVALS: Record<ChordQuality, readonly number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
};

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** 音名转 MIDI。接受 `c4`、`F#3`、`bb2` 这类写法。 */
export function nameToMidi(name: string): number {
  const match = /^([a-gA-G])([#b]{0,2})(-?\d+)$/.exec(name.trim());
  if (!match) throw new Error(`无法识别的音名：${name}`);

  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[match[1]!.toLowerCase() as 'c'];
  const accidental = (match[2] ?? '').split('').reduce((sum, ch) => sum + (ch === '#' ? 1 : -1), 0);
  return base + accidental + (Number(match[3]) + 1) * 12;
}

/** MIDI 转回音名（用 `b` 表示降号，与 mini-notation 一致）。 */
export function midiToName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NAMES[((midi % 12) + 12) % 12]}${octave}`;
}

/**
 * 构造一个和弦，返回出来的字符串可直接放进 mini-notation。
 *
 * ```ts
 * chord('c4', 'min')          // → 'c4,eb4,g4'
 * note(chord('c4', 'min'))    // 三音同时发声
 * ```
 */
export function chord(root: string, quality: ChordQuality = 'maj'): string {
  const rootMidi = nameToMidi(root);
  return INTERVALS[quality].map((offset) => midiToName(rootMidi + offset)).join(',');
}

/**
 * 把一串和弦进行写成 pattern，每个和弦占一个小节。
 *
 * ```ts
 * progression([['c3', 'maj'], ['a2', 'min'], ['f2', 'maj'], ['g2', 'maj']])
 * // → note('[c3,e3,g3] [a2,c3,e3] [f2,a2,c3] [g2,b2,d3]')
 * ```
 */
export function progression(steps: ReadonlyArray<readonly [string, ChordQuality?]>) {
  const bars = steps.map(([root, quality]) => `[${chord(root, quality ?? 'maj')}]`);
  return note(bars.join(' '));
}

/**
 * 根据根音生成自然大调音阶（走音名，不套用 Strudel 的 scale 参数）。
 */
export function majorScale(root: string): string[] {
  const steps = [0, 2, 4, 5, 7, 9, 11];
  const rootMidi = nameToMidi(root);
  return steps.map((offset) => midiToName(rootMidi + offset));
}
