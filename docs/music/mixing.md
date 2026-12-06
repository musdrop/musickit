# 混音实现

面向框架开发者。操作层面的混音指南见
[skills/musickit/references/mixing.md](../../skills/musickit/references/mixing.md)，
本文只讲实现与取舍。

## 增益链

```
pattern .gain()  ─┐
                  ├─→ 相乘 ─→ MusicEvent.gain ─→ superdough gain 参数
track.gainDb     ─┘
```

计算位于 `packages/strudel/src/compile.ts` 的 `compileComposition()`，结果写入
`MusicEvent.gain` 的线性值。渲染器不重新读取项目配置：

```ts
const trackGain = track.gainDb !== undefined ? dbToGain(track.gainDb) : 1;
const patternGain = typeof value['gain'] === 'number' ? value['gain'] : 1;
const gain = trackGain * patternGain;
```

**增益必须始终生效。** 仅在 pattern 设置 `.gain()` 时才应用 `gainDb`，会让 `gainDb`
对多数轨道静默失效，混音阶段表现为整体电平失控、输出削波。回归测试位于
`packages/strudel/test/compile.test.ts`（`applies track gain even when the pattern
sets no gain`、`defaults to unity gain when neither track nor pattern set it`）。

## 不使用总线限制器

master limiter 会把削波转成失真，掩盖编曲层面的电平问题。当前行为是直接削波并由
`analyze` 报告。总线处理也会扩大 `sum(stems)` 与混音的差异，使分轨无法独立验证。

## 分轨与混音

`filterPlanToTracks()` 从同一 RenderPlan 筛选单轨事件，分轨与混音使用完全相同的事件
数据。三点差异值得注意：

- 分轨保留 `tailSeconds`，否则混响被截断
- 分轨不包含跨轨处理（侧链、共享混响总线）
- 各轨峰值之和超过混音峰值，因为峰值不在同一时刻出现

## 相关代码

- 增益工具：`packages/core/src/pattern.ts` 的 `dbToGain()`、`gainToDb()`
- 音频分析：`packages/analyzer/src/audio.ts`
