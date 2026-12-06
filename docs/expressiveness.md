# 表达能力的边界

MusicKit 在 Strudel 之上加了一层编排与渲染。这层转换会限制部分表达方式。
本文列出**实际测得的限制**，以及每条的成因与绕过方式。

## 核心机制

音乐源码经 `queryRawEvents()` 转换为离散事件（`MusicEvent[]`），
再交给渲染器。任何无法表达为「起点 + 时长 + 参数」的东西都会在这一步被简化。

```
Pattern → queryArc() → Hap[] → 过滤/转换 → MusicEvent[] → superdough
                           ↑
                      限制产生在这里
```

## 限制一：可用函数需显式导入

`@musickit/strudel` 重导出 17 个 Strudel 函数：

```
note s sound n stack cat slowcat silence pure
arrange seq sequence rand irand choose euclid signal
```

Strudel 完整导出 **888 个**。未重导出的常用函数包括：

```
often sometimes sometimesBy every when iter palindrome jux rev ply
echo stut chunk off superimpose arp pick degradeBy swing noise
perlin sine saw square tri fast slow mask struct euclidRot
euclidLegato rarely always almostAlways shuffle scramble bite
splice chop striate slice loopAt fit compress zoom linger
inside outside firstOf lastOf someCycles someone inhabit
```

**绕过**：直接从 `@strudel/core` 导入。Pattern 对象与 MusicKit 兼容，
不需要经过 `@musickit/strudel`：

```ts
import { note } from '@musickit/strudel';
import { every, jux, rev, sometimesBy } from '@strudel/core';

note('c4 e4').s('triangle').every(4, rev)
```

**唯一必须用封装的地方是 `withSeed`**——裸 Strudel 版本只接受函数，
传数字会静默产生空 pattern。

## 限制二：参数键名会被改写

Strudel 的链式方法名与最终参数名不同。实测对照：

| 写法 | hap.value 中的实际键 |
| --- | --- |
| `.lpf(400)` | `cutoff: 400` |
| `.hpf(400)` | `hcutoff: 400` |
| `.gain(0.5)` | `gain: 0.5` |
| `.room(0.3)` | `room: 0.3` |
| `.delay(0.3)` | `delay: 0.3` |
| `.lpenv(2)` | `lpenv: 2` |

MusicKit 不解释这些键，原样传给 superdough，所以**参数本身不会失效**。
但通过 `musickit events --json` 检查事件时看不到 `lpf`，只有 `cutoff`。

## 限制三：参数值可能是嵌套 Pattern

传入 Pattern 而非字面量时，参数值不是数字：

```ts
note('c4').lpf(note('400 4000')).queryArc(0, 1)[0].value
// → { note: 'c4', cutoff: { note: '400 4000' } }
```

`.lpf(sine)` 得到 `cutoff: 0.5`（当拍采样值），而非连续曲线。

`MusicEvent.params` 保留这些原始值，渲染时交给 superdough 处理。
但 `event.gain`、`event.pitch` 等**归一化字段**只能表达单值，
在这类事件上可能为 `undefined` 或采样值。

**影响**：`analyze` 的结果、`events` 的输出、Studio 的钢琴卷帘
只反映归一化字段，无法体现参数调制。

## 限制四：无 `whole` 的 Hap 被丢弃

`queryRawEvents()` 跳过 `hap.whole === null` 的事件。
这类事件是连续控制信号，没有离散起点，无法转换为可触发事件。

实测：

| Pattern | hap 总数 | 丢弃 |
| --- | --- | --- |
| `note('c4 e4').lpf(sine)` | 4 | 0 |
| `s('bd').gain(sine)` | 2 | 0 |
| `signal(x => x * 1000)` | 1 | 1 |

单独使用 `signal()` 作为唯一模式时会被丢弃。参数位置的 `sine` 不受影响
——Strudel 会把它绑定为参数值而非独立事件。

## 限制五：时长由 composition.bars 截断

查询范围固定为 `[0, bars)`。超出部分产生 `EVENTS_BEYOND_LENGTH` 警告
且不会渲染。

不支持开放式时长、无限循环、运行时改变长度。

## 限制六：固定 BPM 与拍号

`Composition.bpm` 与 `timeSignature` 是单值。不支持：

- 曲中变速（`setcps` 等）
- 拍号变化
- 非 4/4 的混用

**成因**：`secondsPerCycle` 在编译期计算一次，用于整个作品。
见 `packages/strudel/src/compile.ts`。

## 限制七：MIDI 导出是有损的

只有带 `pitch` 的事件能进入 MIDI。采样触发、效果器、参数调制、
连续变化全部丢失。`musickit export` 会报告跳过数量。

## 限制八：SuperDough 是渲染器

最终声音由 superdough 合成。Strudel 支持的每个参数都能到达它，
但超出 superdough 能力的效果（如任意 AudioWorklet）需要扩展渲染层。

---

## 实际影响评估

| 场景 | 是否受限 |
| --- | --- |
| 常规编曲（音符、和弦、鼓、效果器） | 不受限 |
| 使用 Strudel 冷门函数 | 需从 `@strudel/core` 导入，不受限 |
| 参数调制（`lpf(sine)`） | 听感正常，但事件数据不体现 |
| 独立 `signal()` 作为声音源 | 受限 |
| 曲中变速、拍号变化 | 受限 |
| 微分音、非标准音高 | 需绕开 MIDI 导出 |

**结论**：常规音乐创作不受表达限制。受限的是元数据层面——
事件列表、钢琴卷帘、MIDI 导出无法反映调制与连续变化，
但渲染出的音频是完整的。

## 相关

- 事件模型：`packages/core/src/types.ts` 的 `MusicEvent`
- 转换实现：`packages/strudel/src/adapter.ts`
- 编译：`packages/strudel/src/compile.ts`
