# 曲式编排

`defineSection` 是**元数据**——画时间轴标尺、记录意图，不改变任何音符。
要让段落听起来不同，得改 pattern。

## 两种编排方式

### `arrange` —— 内容本身在变

```ts
arrange([
  8, note('g4 e4 c5 ~').s('triangle'),
  8, note('c5 b4 a4 ~').s('triangle'),
])
```

各段小节数**必须加起来等于 `bars`**，且**每段都必须真有内容**（不能放 `s('~')`，
原因见 [pitfalls.md](pitfalls.md) 第 2 条）。

### `mask` —— 同一条循环开关

```ts
note('hh*8').mask('<0 0 1 1>')     // 前两小节静音，后两小节进
```

`<...>` 里每个值代表**一小节**。

内容在变用 `arrange`；同一条循环只是进出用 `mask`。两者能叠加：`arrange` 切换
内容，`mask` 控制整体进出。

```ts
stack(
  note('c2').mask('<0 1 1 1>'),      // 贝斯第 2 小节进
  note('hh*4').mask('<0 0 1 1>'),    // 踩镲第 3 小节进
)
```

## 常见曲式

| 需求 | 做法 |
| --- | --- |
| 前奏只有铺底 | 其余轨 `.mask('<0 0 1 1 ...>')` |
| 主歌/副歌鼓组不同 | `arrange` 两段，各有自己的鼓 pattern |
| 副歌加主旋律 | 旋律轨 `mask` 只在副歌为 1 |
| 尾奏渐出 | `arrange` 最后一段用更稀疏的 pattern |
| 某轨只在高潮出现 | `mask` + 更低的 `gainDb` |

## 验证曲式

```bash
npm run events -- my-song/main --track lead --from-bar 0 --to-bar 8    # 该静音的确实是 0
npm run events -- my-song/main --track lead --from-bar 8 --to-bar 12   # 该出声的确实有
npm run inspect -- my-song/main -- --symbolic                          # 哪几小节完全没声音
```

`--symbolic` 的 `silentBars` 是最快的排查入口。不该空的小节空了，通常是
`arrange` 小节数不够，或 `mask` 写错位。

## 值得认真写段落

`defineSection` 虽然不改变音乐，但它让 Studio 时间轴有标尺，也让 `bar` 数字
和音乐直觉对得上：

```ts
sections: [
  defineSection({ id: 'intro',  name: '前奏', startBar: 0,  bars: 4 }),
  defineSection({ id: 'verse',  name: '主歌', startBar: 4,  bars: 8 }),
  defineSection({ id: 'chorus', name: '副歌', startBar: 12, bars: 8 }),
  defineSection({ id: 'outro',  name: '尾奏', startBar: 20, bars: 4 }),
]
```

段落越界或互相重叠会被 `defineComposition` 直接拒绝。
