# 混音实现说明

> 面向框架开发者。**用户视角的混音指南在
> [../skills/musickit/references/mixing.md](../skills/musickit/references/mixing.md)**，
> 那里有电平和弦、目标峰值表。本文只讲实现层面的决策。

## 增益链

```
pattern .gain()  ─┐
                  ├─→ 相乘 ─→ MusicEvent.gain ─→ superdough 的 gain 参数
track.gainDb     ─┘
```

计算在 `packages/strudel/src/compile.ts` 的 `compileComposition()` 里完成，
结果写进 `MusicEvent.gain`（线性值）。渲染器不再重新读项目配置：

```ts
const trackGain = track.gainDb !== undefined ? dbToGain(track.gainDb) : 1;
const patternGain = typeof value['gain'] === 'number' ? value['gain'] : 1;
const gain = trackGain * patternGain;
```

## 曾经的一个 bug

早期实现是：

```ts
const gain = typeof value['gain'] === 'number'
  ? value['gain'] * dbToGain(track.gainDb)   // ← 只有 pattern 有 gain 时才乘
  : undefined;
```

pattern 没写 `.gain()` 时 `gainDb` 被完全忽略。后果是「调 `gainDb` 没反应」，
而且唯一能让轨道有音量的方式是加一个多余的 `.gain()`。

第一次真实混音因此在 0 dBFS 削波、679 个削波样本——因为所有轨都按 pattern
默认增益 1 在响。

修复后加了回归测试（`packages/strudel/test/compile.test.ts`）：

```
'applies track gain even when the pattern sets no gain'
'defaults to unity gain when neither track nor pattern set it'
```

## 为什么没有总线限制器

当前版本不做 master limiter，理由是：

1. **它会掩盖编曲错误。** 限制器把削波变成「响但糊」，用户听不出问题在哪。
   现在的行为是直接削波，`analyze` 报出来，用户被迫去修根因。
2. **分轨与混音的一致性。** 有总线限制器后，`sum(stems)` 与 mix 的差异会更大，
   而规格 §10.6 要求区分「独立分轨」与「经过总线处理的最终混音」。

如果将来加，需要同时提供「关掉限制器」的选项，否则回归测试无法比较。

## 分轨与混音的关系

`filterPlanToTracks()` 从同一个 RenderPlan 里筛出单轨事件，
所以分轨用的是**和混音完全相同的事件数据**，只是少了其他轨。

但要注意：

- 分轨**保留** `tailSeconds`，否则混响会被截断
- 分轨**不含**跨轨处理（侧链、共享混响总线）
- 各轨峰值之和会超过混音峰值，因为峰值不在同一时刻出现

## 相关

- 用户侧指南：[skills/musickit/references/mixing.md](../skills/musickit/references/mixing.md)
- 增益工具：`packages/core/src/pattern.ts` 的 `dbToGain()` / `gainToDb()`
- 音频分析：`packages/analyzer/src/audio.ts`
