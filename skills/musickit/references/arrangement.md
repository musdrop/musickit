# 曲式编排：让段落真正听起来不一样

`defineSection` 是**元数据**。它画标尺、记录意图，不改变任何轨道。
要让一条轨在不同段落播放不同内容，有两个机制。

## 严重警告：`arrange` 里有休止符会静音整条轨

这是本技术栈最反直觉的行为，实测于 Strudel 1.3.0：

```ts
arrange([8, s('~'), 4, note('c5 e5'), 4, s('~')])
// ↑ 查询任何小节都返回零事件，包括第 8-11 小节
```

只要有一段是 `s('~')` 或 `silence`，**整个** pattern 返回零事件。
它不报错，整条轨就是没声音。

| Pattern | 16 小节内每小节的事件数 |
| --- | --- |
| `arrange([8, s('~'), 4, note(...), 4, s('~')])` | `[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]` |
| `arrange([8, silence, 8, note(...)])` | `[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]` |
| `arrange([4, note(...), 12, note(...)])` | 每小节都有 |

**结论：`arrange` 的每一段都必须是真有内容的 pattern。** 只有在这种前提下
它才是安全的。

## 用 `.mask()` 做段落开关

`mask` 接受一个逐小节 0/1 的模式，可靠地静音 0 的小节：

```ts
note('g4 e4 c5 ~')
  .s('triangle')
  .mask('<0 0 0 0 0 0 0 0 1 1 1 1 0 0 0 0>')   // 只在 8-11 小节发声
```

`<...>` 里每个值代表**一小节**。上面这行实测的事件数：

```
小节 [ 0, 4) ->  0 个事件
小节 [ 4, 8) ->  0 个事件
小节 [ 8,12) -> 12 个事件
小节 [12,16) ->  0 个事件
```

`mask` 也能配合效果器使用，且顺序无关（`...delay().mask()` 和
`...mask().delay()` 都正常）。

## 两种合法的编排方式

**A. 所有段都有内容的 `arrange`** —— 适合持续变化：

```ts
arrange([
  8, note('g4 e4 c5 ~').s('triangle'),
  8, note('c5 b4 a4 ~').s('triangle'),
])
```

各段小节数**必须加起来等于 `bars`**。少了尾巴会静音，多了会触发
`EVENTS_BEYOND_LENGTH` 警告。

**B. 重复 pattern + `mask`** —— 适合「某条轨到副歌才进」：

```ts
note('hh*8').mask('<0 0 1 1>')   // 前奏静音，之后进入
```

轨道是一条循环、只是开关切换时用 B；内容本身在变时用 A。

## `stack` 与 `mask` 配合

分层可以各自独立开关：

```ts
stack(
  note('c2').mask('<0 1 1 1>'),      // 贝斯第 2 小节进
  note('hh*4').mask('<0 0 1 1>'),    // 踩镲第 3 小节进
)
```

## 验证曲式

```bash
npx musickit events my-song --track lead --from-bar 0 --to-bar 8    # 应为 0
npx musickit events my-song --track lead --from-bar 8 --to-bar 12   # 应有音符
```

`npx musickit inspect my-song --symbolic` 还会给出每条轨的
`firstEventBar` / `lastEventBar`，以及全局的 `silentBars` 列表，
能直接抓出「该响却没响」的问题。

## 常见错误

| 现象 | 原因 |
| --- | --- |
| 整条轨静音 | `arrange` 里有一段是休止符——见开头警告 |
| 第 N 小节之后全静音 | `arrange` 各段小节数加起来小于 `bars` |
| 出现 `EVENTS_BEYOND_LENGTH` | `arrange` 各段加起来超过 `bars` |
| `mask` 关错了小节 | `<...>` 每个值是**一小节**，不是一拍 |
| 段落「变了」但声音没变 | 只改了 `defineSection` 元数据，没改 pattern |
