# 已知陷阱

这些问题的共同点：**不报错，只是结果不对**。读代码看不出来，必须靠命令验证。

按「踩到概率 × 排查难度」排序。

---

## 1. `withSeed` 传数字 → 整条轨静默

```ts
withSeed(42, pat)        // ✗ 数字：返回空 pattern，无任何报错
withSeed(() => 42, pat)  // ✓ 函数
pat.seed(42)             // ✓ 链式也可以
```

Strudel 原生 `withSeed` 的第一个参数是**函数** `(seed) => seed`，不是数字。
传数字时它不抛错，只是求值时返回 `[query] error: t is not a function` 到
stderr，然后 pattern 变成空的。

`@musickit/strudel` 的封装接受数字，推荐用它：

```ts
import { withSeed } from '@musickit/strudel';
withSeed(42, s('hh*4').degradeBy(0.3))   // ✓
```

**症状**：`inspect` 显示某条轨 `eventCount: 0`。

---

## 2. `arrange` 里有休止符 → 整条轨静默

```ts
arrange([8, s('~'), 4, note('c5'), 4, s('~')])   // ✗ 全部 16 小节都是 0 事件
```

只要**任意一段**是 `s('~')` 或 `silence`，整个 pattern 返回零事件。
不是只有那一段静音——是整条轨全哑。

实测（Strudel 1.3.0）：

| Pattern | 16 小节内每小节事件数 |
| --- | --- |
| `arrange([8, s('~'), 4, note(...), 4, s('~')])` | `[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]` |
| `arrange([8, silence, 8, note(...)])` | `[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]` |
| `arrange([4, note(...), 12, note(...)])` | 每小节都有 |

**正确做法**：用 `.mask()` 开关段落。

```ts
note('g4 e4 c5 ~').s('triangle').mask('<0 0 0 0 0 0 0 0 1 1 1 1 0 0 0 0>')
// 只在 8-11 小节发声，每个值是「一小节」
```

**症状**：某条轨完全没声音，且 `arrange` 里写了 `s('~')`。

---

## 3. `gainDb` 与 `.gain()` 相乘

```
最终增益 = dbToGain(track.gainDb ?? 0) × (pattern .gain() ?? 1)
```

同时写 `gainDb: -6` 和 `.gain(0.5)`，结果是四分之一振幅（−12 dB），不是 −6 dB。

**症状**：改了 `gainDb` 但声音变化没有预期那么大，或比预期小很多。

---

## 4. 三音和弦比单音高约 9.5 dB

不是「每个音大三倍」，而是峰值约三倍，相对单声部同增益是 **+9.5 dB**。

给原本弹单音的轨道加上和弦时，预期峰值会跳约 9.5 dB。
`works/midnight-drive` 里钢琴轨（三音和弦）需要 `gainDb: -10`
才能压到 −10 dBFS，而底鼓（单声部）只要 `-3`。

**症状**：加和弦后混音削波。

---

## 5. `arrange` 小节数之和 ≠ `bars`

```ts
bars: 16
arrange([8, a, 4, b])     // ✗ 只有 12 小节，后 4 小节静音
arrange([8, a, 12, b])    // ✗ 20 小节，触发 EVENTS_BEYOND_LENGTH 警告
```

**症状**：尾巴没声音，或 `check` 报 `EVENTS_BEYOND_LENGTH`。

---

## 6. 臆造音色名

```ts
note('c4').s('grand_piano')    // ✗ 不存在，静默无声
```

项目**没有捆绑采样**。可用音色只有合成器与噪声：

```bash
npm run instruments    # 查全部可用
```

**症状**：某条轨 0 声音，但事件数是正常的。
这是最容易漏的一种——`inspect` 显示有事件，只是渲染时没声。

---

## 7. 用 `analyze` 的结果判断「好不好听」

`integratedLufs` 是**未加权 RMS 近似**，不是 BS.1770 认证测量。
它能告诉你「比上次响」，不能告诉你「听起来平衡」。

音乐好不好听只能靠人听。工具只保证技术正确性（不削波、不静音、电平合理）。

---

## 排查顺序

```bash
npm run inspect -- <work>/<id>                    # 1. 哪条轨是 0
npm run inspect -- <work>/<id> --symbolic         # 2. 哪些小节是空的
npm run instruments                               # 3. 音色名对吗
npm run events -- <work>/<id> --track <t> --from-bar 0 --to-bar 4   # 4. 音符对吗
npm run render -- <work>/<id> --stems && npm run analyze -- out/<work>/<id>.wav --json  # 5. 电平对吗
```
