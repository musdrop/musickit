# Strudel 模式

音符、节奏、和声、参数、采样都是 Strudel 的职责，MusicKit 只加工程组织与渲染。

**`@musickit/strudel` 整包重导出 `@strudel/core`**，一个函数都没少。它额外装了
mini-notation 解析器，所以从它导入即可，不需要两个来源：

```ts
import { note, s, stack, arrange, every, jux, withSeed, strudelPattern } from '@musickit/strudel';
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

一个 cycle 就是一个小节。96 BPM 的 4/4 一小节是 2.5 秒；`"c4 e4 g4 b4"` 在第一
小节放四个四分音符，然后循环。

## 无采样也能用的音色

`triangle`、`sine`、`sawtooth`、`square`，以及噪声 `white`、`pink`、`brown`。
项目不捆绑鼓组采样，用 `npm run instruments` 查全部可用。

```ts
note('c2 ~ g2 ~').s('triangle').lpf(520)     // 贝斯
note('[c4,eb4,g4]').s('sawtooth').lpf(1800)  // 键盘
s('white').decay(0.09).sustain(0).gain(0.5)  // 军鼓感
```

要真实采样，把文件放进 `shared/samples/` 或作品自己的 `assets/samples/`，然后在
composition 里用 `assets` 声明它——**采样不会自动加载**：

```ts
export default defineComposition({
  id: 'main',
  // ...
  assets: [{ id: 'kick', kind: 'sample', url: './assets/samples/kick.wav' }],
  tracks: [
    defineTrack({ id: 'drums', name: '鼓', type: 'sample',
      pattern: strudelPattern(s('kick').struct('x ~ x ~')) }),
  ],
});
```

`url` 相对作品目录解析。`id` 就是 `s()` 里用的名字。声明之后渲染器会在调度
事件前把它注册进音频引擎；不声明直接引用会得到 `sound X not found`。

## 常用参数

`gain` `pan` `attack` `decay` `sustain` `release` `lpf` `hpf` `room` `roomsize`
`delay` `delaytime` `speed` `velocity`

链式方法名与事件里的键名不同（`.lpf(400)` → `cutoff: 400`），参数本身正常生效，
只是 `events` 里看到的是键名。完整对照见
[expressiveness.md](../../../docs/music/expressiveness.md)。

## 可复现的随机

```ts
import { withSeed } from '@musickit/strudel';
withSeed(42, s('hh*4').degradeBy(0.3))
```

按轨派生种子，避免静音一条轨时改变另一条的随机性：

```ts
import { deriveTrackSeed } from '@musickit/strudel';
```

`withSeed` 传数字会静默产出空 pattern，原因与原生写法见
[pitfalls.md](pitfalls.md) 第 1 条。

## 分层

```ts
stack(
  note('c2').s('sine').struct('x ~ ~ ~'),
  note('g1').s('sine').slow(4),
)
```

`stack` 让多个 pattern 同时播放，各自保留自己的 `whole` 区间。被 `.slow(4)`
拉长到四小节的音符是**一个事件**，不是四个——MusicKit 查询完整区间，不会每小节
重触发。

## 调试

```bash
npm run events -- my-song/main --track bass --from-bar 0 --to-bar 2
```

什么都打印不出来说明这个 pattern 是静的。排查顺序见
[pitfalls.md](pitfalls.md)。
