# Composition API 参考

来源：`@musickit/core`（类型与校验）、`@musickit/strudel`（引擎）。

## `defineComposition(input)`

校验并返回 `Composition`。失败时抛出 `CompositionValidationError`，
一次性列出**全部**问题，不会只报第一个。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | `^[a-zA-Z0-9._-]+$`，决定输出文件名 |
| `title` | `string` | 是 | 显示名 |
| `bpm` | `number` | 是 | > 0 且 ≤ 1000。当前版本整曲固定 |
| `timeSignature` | `{numerator, denominator}` | 否 | 默认 4/4 |
| `bars` | `number` | **是** | 正整数，作品总长度 |
| `seed` | `number` | 否 | 作品级随机种子 |
| `description` | `string` | 否 | Studio 里显示 |
| `tracks` | `Track[]` | 是 | 至少一条 |
| `sections` | `Section[]` | 否 | 仅元数据，用于可视化 |

除 Zod 之外的校验：轨道 id 重复、段落 id 重复、段落超出 `bars`、
段落互相重叠，都会被拒绝。

## `defineTrack(input)`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 作品内唯一 |
| `name` | `string` | 显示名 |
| `type` | `"instrument" \| "sample"` | 决定检查器显示钢琴卷帘还是事件列表 |
| `color` | `string` | 十六进制，如 `"#2563EB"` |
| `instrument` | `string` | 逻辑音色名 |
| `gainDb` | `number` | −96…24。**与 pattern 的 `.gain()` 相乘** |
| `pan` | `number` | −1…1 |
| `pattern` | `MusicPattern` | 用 `strudelPattern(...)` 包装 |
| `params` | `Record<string, unknown>` | 合并进该轨每个事件 |

## `defineSection(input)`

`{ id, name, startBar, bars, color? }`。`startBar` 从 0 开始。

**段落只是元数据。** 它画时间轴标尺、描述曲式意图，**不会**改变任何
pattern 播放的内容。要让段落真正有区别，得写不同的 pattern——
见 [arrangement.md](arrangement.md) 和 Strudel 的 `arrange`。

## `defineProject(input)`

`{ compositions: Composition[] }`。一个项目可以有多首作品，Studio 全部列出。
作品 id 必须唯一。

## 模式

`strudelPattern(...)` 把 Strudel pattern 包成 MusicKit 的引擎无关句柄。
Strudel 的辅助函数从 `@musickit/strudel` 导入，不要直接从 `@strudel/core`
导入——前者会帮你安装好 mini-notation 解析器。

```ts
import { note, s, stack, arrange, withSeed, strudelPattern } from '@musickit/strudel';
```

## 时间单位（`@musickit/core`）

```ts
secondsPerBar(96)                        // 2.5
compositionDurationSeconds(64, 96)       // 160
barRangeToSeconds(8, 16, 96)             // { startSeconds: 20, endSeconds: 40 }
displayBar(0)                            // 1
```

一个 Strudel cycle 就是一个小节。内部时间保留精确分数，只有在生成
Render Plan 或导出时才换算成秒。

## 增益工具

```ts
dbToGain(-6)    // 0.501...
gainToDb(0.5)   // -6.02...
clampPan(2)     // 1
```

## Render Plan

`compileComposition(composition)` 返回 `{ plan?, diagnostics }`。
单条轨出错时**不会抛异常**，而是记一条诊断继续下去——这样 Studio 才能保留
上一次有效版本。

```ts
{
  compositionId, revision, bpm, timeSignature, bars,
  durationSeconds,   // 音乐本体时长，不含尾音
  tailSeconds,       // 额外渲染的效果尾音
  tracks: [{ id, name, type, color, instrument, gainDb, pan, eventCount }],
  assets: [],
  events: [{
    id, trackId, type: 'note'|'sample'|'control',
    startCycle, durationCycles, startSeconds, durationSeconds,
    pitch?, frequency?, gain?, pan?, instrumentId?, sampleId?,
    params   // 引擎原始参数，原样保留
  }]
}
```

`revision` 是音乐定义的内容哈希。bpm、bars、拍号、seed、轨道或音量变化时它
会变。

### 诊断码

| 码 | 级别 | 含义 |
| --- | --- | --- |
| `TRACK_PATTERN_FAILED` | error | pattern 求值时抛异常 |
| `TRACK_EMPTY` | warning | 轨道产生 0 个事件 |
| `EVENTS_BEYOND_LENGTH` | warning | 有事件起始于声明的 `bars` 之后 |
| `COMPOSITION_STRUCTURE` | error | `check` 发现的结构问题 |
