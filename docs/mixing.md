# 混音实现

面向框架开发者。用户视角的混音指南见
[skills/musickit/references/mixing.md](../skills/musickit/references/mixing.md)。

## 增益链

```
pattern .gain()  ─┐
                  ├─→ 相乘 ─→ MusicEvent.gain ─→ superdough gain 参数
track.gainDb     ─┘
```

计算位于 `packages/strudel/src/compile.ts` 的 `compileComposition()`，
结果写入 `MusicEvent.gain` 的线性值。渲染器不重新读取项目配置：

```ts
const trackGain = track.gainDb !== undefined ? dbToGain(track.gainDb) : 1;
const patternGain = typeof value['gain'] === 'number' ? value['gain'] : 1;
const gain = trackGain * patternGain;
```

## 增益必须始终生效

`gainDb` 与 pattern 的 `.gain()` 是独立维度：前者是混音决策，
后者是音乐表达。任一未设置时应取单位值，而不是让另一个失效。

错误实现是仅在 pattern 设置 `.gain()` 时才应用 `gainDb`：

```ts
// 错误：未设 .gain() 的轨道会忽略 gainDb
const gain = typeof value['gain'] === 'number'
  ? value['gain'] * dbToGain(track.gainDb)
  : undefined;
```

后果是 `gainDb` 对多数轨道无效，唯一能调整音量的方式是添加多余的
`.gain()`。该行为在混音阶段表现为整体电平失控：所有轨道按默认增益叠加，
输出削波。

相关回归测试位于 `packages/strudel/test/compile.test.ts`：

- `applies track gain even when the pattern sets no gain`
- `defaults to unity gain when neither track nor pattern set it`

## 不使用总线限制器

当前实现不包含 master limiter，理由：

**掩盖编曲错误。** 限制器将削波转换为失真，用户听到的是"响但糊"，
无法定位问题。当前行为直接削波并由 `analyze` 报告，迫使修正根因。

**破坏分轨与混音的一致性。** 加入总线限制后，`sum(stems)` 与混音的差异
进一步扩大。规格 §10.6 要求区分独立分轨与经过总线处理的最终混音。

若将来引入，需同时提供禁用选项，否则回归测试无法比较电平。

## 分轨与混音的关系

`filterPlanToTracks()` 从同一 RenderPlan 筛选单轨事件，分轨使用与混音
完全相同的事件数据。

需要注意：

- 分轨保留 `tailSeconds`，否则混响被截断
- 分轨不包含跨轨处理（侧链、共享混响总线）
- 各轨峰值之和超过混音峰值，因为峰值不在同一时刻出现

## 相关

- 用户侧指南：[skills/musickit/references/mixing.md](../skills/musickit/references/mixing.md)
- 增益工具：`packages/core/src/pattern.ts` 的 `dbToGain()`、`gainToDb()`
- 音频分析：`packages/analyzer/src/audio.ts`

