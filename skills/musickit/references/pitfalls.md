# 已知陷阱

共同点：**不报错，只是结果不对**。读代码看不出来，必须靠命令验证。
按「踩到概率 × 排查难度」排序。

---

## 1. `withSeed` 传数字 → 整条轨静默

Strudel 原生 `withSeed` 的第一个参数是**函数** `(seed) => seed`。传数字不抛错，
只在 stderr 留下一行 `[query] error: t is not a function`，pattern 变成空的。

```ts
withSeed(42, pat)        // ✗ 静默空 pattern
withSeed(() => 42, pat)  // ✓ 原生写法
pat.seed(42)             // ✓ 链式
```

`@musickit/strudel` 的封装接受数字，用它即可：

```ts
import { withSeed } from '@musickit/strudel';
withSeed(42, s('hh*4').degradeBy(0.3))
```

## 2. `arrange` 里有休止符 → 整条轨静默

只要**任意一段**是 `s('~')` 或 `silence`，整个 pattern 返回零事件——不是那一段
静音，是整条轨全哑。实测（Strudel 1.3.0，16 小节内每小节事件数）：

| Pattern | 结果 |
| --- | --- |
| `arrange([8, s('~'), 4, note(...), 4, s('~')])` | 全 0 |
| `arrange([8, silence, 8, note(...)])` | 全 0 |
| `arrange([4, note(...), 12, note(...)])` | 正常 |

要用段落开关某条轨，改用 `.mask('<0 0 1 1>')`（每个值一小节）。见
[arrangement.md](arrangement.md)。

## 3. `gainDb` 与 `.gain()` 相乘

```
最终增益 = dbToGain(track.gainDb ?? 0) × (pattern .gain() ?? 1)
```

同时写 `gainDb: -6` 和 `.gain(0.5)` 得到 −12 dB，不是 −6 dB。

## 4. 三音和弦比单音高约 9.5 dB

不是「三个音就大三倍」——峰值约三倍，相对单声部同增益是 **+9.5 dB**。
给原本单音的轨加和弦，峰值会跳约 9.5 dB。

## 5. `arrange` 各段小节数之和 ≠ `bars`

少了尾巴静音，多了触发 `EVENTS_BEYOND_LENGTH` 警告。

## 6. 臆造音色名

```ts
note('c4').s('grand_piano')    // ✗ 不存在，静默无声
```

项目不捆绑采样，可用音色只有合成器与噪声，用 `npm run instruments` 查。
**这是最容易漏的一种**：`inspect` 显示事件数正常，只是渲染时没声。

## 7. 用 `analyze` 判断「好不好听」

`integratedLufs` 是未加权 RMS 近似，不是 BS.1770 认证测量。它能说「比上次响」，
不能说「听起来平衡」。工具只保证技术正确性，审美判断只能靠人。

---

## 排查顺序

```bash
npm run --silent inspect -- <work>/<id>                  # 1. 哪条轨是 0
npm run --silent inspect -- <work>/<id> -- --symbolic    # 2. 哪些小节是空的
npm run instruments                             # 3. 音色名对吗
npm run events -- <work>/<id> --track <t> --from-bar 0 --to-bar 4   # 4. 音符对吗
npm run render -- <work>/<id> --stems           # 5. 电平对吗
npm run --silent analyze -- out/<work>/<id>.wav --json
```
