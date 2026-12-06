/**
 * 可复用的效果塑形。
 *
 * 这些是 Strudel 参数方法的组合封装，不是新的引擎能力：每个函数最终返回的
 * 仍是普通 `Pattern`，可以继续链式调用任意 Strudel 方法。
 */

import type { Pattern } from '@musickit/strudel';

/**
 * 慢速淡入：把 attack 拉长，用于铺底与长音。
 */
export function fadeIn<T>(pattern: Pattern<T>, seconds = 1.5): Pattern<T> {
  return pattern.attack(seconds);
}

/**
 * 磁带饱和感：低通 + 轻微失谐 + 短延迟，Lo-fi 常用配方。
 *
 * 注意 `.delay()` 会让 WAV 渲染失去逐字节可复现性（混响/延迟的脉冲响应
 * 由 `Math.random()` 生成）。
 */
export function tapeSaturation<T>(pattern: Pattern<T>, amount = 1): Pattern<T> {
  return pattern
    .lpf(1600 / amount)
    .delay(0.12 * amount)
    .delaytime(0.05)
    .room(0.25 * amount);
}

/**
 * 侧链感的降幅塑形。
 *
 * 真正的侧链需要总线级别的增益自动化，而 Render Plan 目前是每条轨独立
 * 渲染的。这里用逐小节变化的 `gain` pattern 近似：落点处压低，其余恢复。
 * 听感上接近侧链，但它是音乐表达而非信号处理——这正是可以用 pattern
 * 表达的东西。
 */
export function ducker<T>(pattern: Pattern<T>, floor = 0.55, depth = 4): Pattern<T> {
  // '<...>' 每个值一个小节；用 floor..1 之间的弛张曲线近似 pumping
  const steps = Array.from({ length: depth }, (_, i) =>
    i === 0 ? floor : Math.min(1, floor + (1 - floor) * (i / depth)),
  );
  return pattern.gain(`<${steps.map((v) => v.toFixed(2)).join(' ')}>`);
}
