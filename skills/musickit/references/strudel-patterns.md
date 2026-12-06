# MusicKit 里的 Strudel 模式

MusicKit 不替代 Strudel。音符、节奏、和声、参数、采样都是 Strudel 的职责；
MusicKit 只是加上工程组织与渲染。

从 `@musickit/strudel` 导入——它会帮你装好 mini-notation 解析器。

```ts
import { note, s, stack, arrange, withSeed, strudelPattern } from '@musickit/strudel';
```

## mini-notation 速查

| 语法 | 含义 | 例子 |
| --- | --- | --- |
| 空格 | 一小节内依次 | `"c4 e4 g4 b4"` |
| `~` | 休止 | `"c2 ~ g2 ~"` |
| `[a,b,c]` | 和弦（同时发声） | `"[c4,e4,g4]"` |
| `*n` | 每小节重复 n 次 | `"hh*8"` |
| `<a b>` | 每小节取一个，交替 | `"<c4 d4>"` |
| `a(n,m)` | Euclid 节奏 | `"bd(3,8)"` |

## 一个 cycle 就是一小节

MusicKit 按 **1 cycle = 1 小节** 求值。96 BPM 的 4/4 一小节是 2.5 秒。
`"c4 e4 g4 b4"` 在第一小节放四个四分音符，然后循环。

## 无需采样就能用的音色

`triangle`、`sine`、`sawtooth`、`square`，以及噪声 `white`、`pink`、`brown`。

```ts
note('c2 ~ g2 ~').s('triangle').lpf(520)     // 贝斯
note('[c4,eb4,g4]').s('sawtooth').lpf(1800)  // 键盘
s('white').decay(0.09).sustain(0).gain(0.5)  // 军鼓感
```

当前版本**没有捆绑鼓组采样**。要么像示例那样用合成器做鼓，
要么把真实文件放进 `shared/samples/ 或作品自己的 assets/samples/` 注册。

查当前可用音色：`npm run instruments`。

## 常用参数

`gain`、`pan`、`attack`、`decay`、`sustain`、`release`、`lpf`、`hpf`、
`room`、`roomsize`、`delay`、`delaytime`、`speed`、`velocity`。

## 可复现的随机

```ts
// 我们的封装可以直接传数字：
withSeed(42, s('hh*4').degradeBy(0.3))

// Strudel 原生形式需要传函数：
withSeed(() => 42, pat)      // ✓ 正确
pat.seed(42)                 // ✓ 也可以
withSeed(42, pat)            // ✗ 静默产生空 pattern
```

`withSeed` 一律从 `@musickit/strudel` 导入，它会帮你规整这个差异。

按轨派生种子，避免静音一条轨时改变另一条的随机性：

```ts
import { deriveTrackSeed } from '@musickit/strudel';
```

## 分层

```ts
stack(
  note('c2').s('sine').struct('x ~ ~ ~'),
  note('g1').s('sine').slow(4),
)
```

`stack` 让多个 pattern 同时播放，各自保留自己的 `whole` 区间。
被 `.slow(4)` 拉长到四小节的音符是**一个事件**，不是四个——MusicKit 查询
完整区间，不会每小节重触发一次。

## 完整 Strudel 可用

`@musickit/strudel` 只重导出了 17 个常用函数。Strudel 有 888 个，
其余的直接从 `@strudel/core` 导入即可，Pattern 对象完全兼容：

```ts
import { note } from '@musickit/strudel';
import { every, jux, rev, sometimesBy, echo, palindrome, iter } from '@strudel/core';
```

**例外**：`withSeed` 必须用 `@musickit/strudel` 的封装。裸 Strudel 版本
只接受函数，传数字会静默产生空 pattern。

## 参数键名会被改写

链式方法名与最终参数名不同。实测对照：

| 写法 | 事件里的键 |
| --- | --- |
| `.lpf(400)` | `cutoff: 400` |
| `.hpf(400)` | `hcutoff: 400` |
| `.gain(0.5)` | `gain: 0.5` |
| `.room(0.3)` | `room: 0.3` |

参数本身正常生效，只是 `musickit events` 里看到的是 `cutoff` 而不是 `lpf`。

## 调试 pattern

```bash
npm run events -- my-song/main --track bass --from-bar 0 --to-bar 2
```

什么都打印不出来，就说明这个 pattern 是静的。常见原因：休止符盖住了整个
小节、`withSeed(42, …)` 传错了、或者 `arrange` 的区域没覆盖到这一小节。
