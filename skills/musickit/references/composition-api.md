# Composition API

字段定义来自 `@musickit/core` 的类型与 Zod 校验；`@musickit/strudel` 负责引擎。

## `defineComposition(input)`

校验并返回 `Composition`。失败时抛 `CompositionValidationError`，一次性列出
**全部**问题。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | `^[a-zA-Z0-9._-]+$`，决定输出文件名 |
| `title` | `string` | 是 | 显示名 |
| `bpm` | `number` | 是 | > 0 且 ≤ 1000，整曲固定 |
| `timeSignature` | `{ numerator, denominator }` | 否 | 默认 4/4 |
| `bars` | `number` | 是 | 正整数，作品总长度 |
| `seed` | `number` | 否 | 作品级随机种子 |
| `description` | `string` | 否 | Studio 里显示 |
| `tracks` | `Track[]` | 是 | 至少一条 |
| `sections` | `Section[]` | 否 | 仅元数据，用于可视化 |
| `assets` | `AssetReference[]` | 否 | 渲染前要加载的采样等资源 |

`assets` 每项是 `{ id, kind, url }`：`kind` 取 `sample` / `soundfont` / `impulse`，
`url` 相对作品目录解析，`id` 是 `s()` 里使用的名字。采样无法从 pattern 反推出
文件位置，所以必须显式声明，否则渲染时抛 `sound X not found`。
见 [strudel-patterns.md](strudel-patterns.md)。

除 Zod 之外的校验：轨道 id 或段落 id 重复、段落越出 `bars`、段落互相重叠，
都会被拒绝。

## `defineTrack(input)`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 作品内唯一 |
| `name` | `string` | 显示名 |
| `type` | `"instrument" \| "sample"` | 决定检查器显示钢琴卷帘还是事件列表 |
| `color` | `string` | 十六进制，如 `"#2563EB"` |
| `instrument` | `string` | 逻辑音色名 |
| `gainDb` | `number` | −96…24，与 pattern 的 `.gain()` 相乘 |
| `pan` | `number` | −1…1 |
| `pattern` | `MusicPattern` | 用 `strudelPattern(...)` 包装 |
| `params` | `Record<string, unknown>` | 合并进该轨每个事件 |

## `defineSection(input)`

`{ id, name, startBar, bars, color? }`，`startBar` 从 0 开始。段落只是元数据，
不改变 pattern 播放的内容，见 [arrangement.md](arrangement.md)。

## `defineProject(input)`

`{ compositions: Composition[] }`。一个作品目录可以注册多首，Studio 全部列出。

## 模式包装

`strudelPattern(...)` 把 Strudel pattern 包成引擎无关句柄，`compileComposition`
据此识别来源。Strudel 辅助函数的导入方式与写法见
[strudel-patterns.md](strudel-patterns.md)。

## 时间与增益工具

```ts
secondsPerBar(96)                     // 2.5
compositionDurationSeconds(64, 96)    // 160
barRangeToSeconds(8, 16, 96)          // { startSeconds: 20, endSeconds: 40 }
displayBar(0)                         // 1
dbToGain(-6)                          // 0.501...
gainToDb(0.5)                         // -6.02...
clampPan(2)                           // 1
```

一个 Strudel cycle 就是一个小节。内部时间保留精确分数，只在生成 Render Plan 或
导出时换算成秒。

## Render Plan

`compileComposition(composition)` 返回 `{ plan?, diagnostics }`。单条轨出错时
**不抛异常**，只记一条诊断继续——Studio 才能保留上一次有效版本。

```
{
  compositionId, revision, bpm, timeSignature, bars,
  durationSeconds,   // 音乐本体时长，不含尾音
  tailSeconds,       // 额外渲染的效果尾音
  tracks: [{ id, name, type, color, instrument, gainDb, pan, eventCount }],
  assets: [],
  events: [{ id, trackId, type, startCycle, durationCycles,
             startSeconds, durationSeconds, pitch?, gain?, pan?, params }]
}
```

`revision` 是音乐定义的内容哈希，bpm、bars、拍号、seed、轨道或音量变化时它变。

## 诊断码

| 码 | 级别 | 含义 |
| --- | --- | --- |
| `TRACK_PATTERN_FAILED` | error | pattern 求值时抛异常 |
| `TRACK_EMPTY` | warning | 轨道产生 0 个事件 |
| `EVENTS_BEYOND_LENGTH` | warning | 有事件起始于声明的 `bars` 之后 |
| `COMPOSITION_STRUCTURE` | error | `check` 发现的结构问题 |
