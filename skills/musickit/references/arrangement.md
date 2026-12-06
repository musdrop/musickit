# 曲式编排

`defineSection` 是**元数据**——它画时间轴标尺、记录意图，不改变任何音符。
要让段落真正听起来不同，得改 pattern。

> 踩坑警告：**`arrange` 里有任何休止符会让整条轨静音**。
> 这是最容易中的陷阱，详见 [pitfalls.md](pitfalls.md#2-arrange-里有休止符--整条轨静默)。
> 本文假定你已经知道这一条。

## 两种编排方式

### A. `arrange` —— 内容本身在变

```ts
arrange([
  8, note('g4 e4 c5 ~').s('triangle'),
  8, note('c5 b4 a4 ~').s('triangle'),
])
```

各段小节数**必须加起来等于 `bars`**。少了尾巴静音，多了触发
`EVENTS_BEYOND_LENGTH`。

**前提：每一段都必须真有内容。** 不能放 `s('~')`。

### B. `mask` —— 同一条循环开关

```ts
note('hh*8').mask('<0 0 1 1>')     // 前两小节静音，后两小节进
```

`<...>` 里每个值代表**一小节**。

轨道是一条循环、只是开关切换时用 B；内容本身在变时用 A。

## 组合使用

分层可以各自独立开关：

```ts
stack(
  note('c2').mask('<0 1 1 1>'),      // 贝斯第 2 小节进
  note('hh*4').mask('<0 0 1 1>'),    // 踩镲第 3 小节进
)
```

同一条轨上 `arrange` 与 `mask` 也能叠加：用 `arrange` 切换内容，
再用 `mask` 控制整体进出。

## 常见的曲式写法

| 需求 | 做法 |
| --- | --- |
| 前奏只有铺底 | 其余轨 `.mask('<0 0 1 1 ...>')` |
| 主歌/副歌鼓组不同 | `arrange` 两段，各有自己的鼓 pattern |
| 副歌加主旋律 | 旋律轨 `mask` 只在副歌为 1 |
| 尾奏渐出 | `arrange` 最后一段用更稀疏的 pattern |
| 某轨只在高潮出现 | `mask` + 更低的 `gainDb` |

## 验证曲式

```bash
# 该静音的地方确实是 0
npm run events -- my-song/main --track lead --from-bar 0 --to-bar 8

# 该出声的地方确实有音符
npm run events -- my-song/main --track lead --from-bar 8 --to-bar 12

# 全局看：哪几小节完全没声音
npm run inspect -- my-song/main --symbolic
```

`--symbolic` 的 `silentBars` 是最快的排查入口。
如果列表里有不该空的小节，通常是 `arrange` 小节数不够，或 `mask` 写错位。

## 结构建议

`defineSection` 虽然不改变音乐，但值得认真写：

```ts
sections: [
  defineSection({ id: 'intro', name: '前奏', startBar: 0,  bars: 4  }),
  defineSection({ id: 'verse', name: '主歌', startBar: 4,  bars: 8  }),
  defineSection({ id: 'chorus', name: '副歌', startBar: 12, bars: 8 }),
  defineSection({ id: 'outro', name: '尾奏', startBar: 20, bars: 4  }),
]
```

它让 Studio 的时间轴有标尺，也让 `bar` 数字和你的音乐直觉对得上。
合并段落时会一眼看出哪里的 `startBar` 算错了。
