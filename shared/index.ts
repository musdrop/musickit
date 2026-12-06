/**
 * `@musickit/shared` 的公开入口。
 *
 * 作品通过包名导入，而不是相对路径穿越目录——这样重构 shared/ 的内部结构
 * 不会破坏引用它的作品。
 */

export { chord, progression, majorScale, nameToMidi, midiToName } from './patterns/harmony.ts';
export type { ChordQuality } from './patterns/harmony.ts';

export { ducker, fadeIn, tapeSaturation } from './effects/shaper.ts';
