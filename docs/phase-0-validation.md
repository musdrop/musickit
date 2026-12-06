# Phase 0 — 技术验证报告

> 状态：**通过**（全部关键未知项已解决）
> 日期：2026-12-06
> 环境：Windows，Node v24.21.0，pnpm 11.28.5
> 锁定版本：`@strudel/core@1.3.0`、`@strudel/mini@1.3.0`、`superdough@1.4.0`、
> `node-web-audio-api@2.3.0`

本文记录规格「Phase 0 — 核心技术验证」里程碑（§10.3 / §20）的结果。
规格验证表中的每一项都附有观测到的证据。

---

## 结论摘要

| # | 验证项 | 规格要求的成功条件 | 结果 |
|---|---|---|---|
| 1 | 独立加载 Strudel | 不依赖官方 REPL 即可执行 Pattern | **通过** |
| 2 | 音频事件查询 | 正确获得音符、采样与时间参数 | **通过** |
| 3 | 音频合成 | 能实际播放合成器与本地采样 | **通过** |
| 4 | 音频上下文注入 | 能用离线 AudioContext | **通过** |
| 5 | 效果器渲染 | 滤波、延迟、混响正确输出 | **通过**（见注意事项） |
| 6 | 随机模式 | 固定环境下重复输出一致 | **通过** |
| 7 | 浏览器外控制 | CLI 能驱动渲染 | **通过**（进程内，无需浏览器） |
| 8 | 分轨输出 | 各轨可独立渲染 | **通过** |

八项全部通过。

其中第 7 项的结论与规格预期不同：规格设想通过无头 Chromium 驱动渲染
（§10.3），实测表明离线渲染可在 Node 中直接完成，无需浏览器。
该差异的影响见文末「与规格的偏离」。

---

## 1. 独立 Strudel + mini-notation

`@strudel/core` 与 `@strudel/mini` 在纯 Node ESM 下可直接加载，
不需要 REPL 的 transpiler，只需要一行接线：

```js
import { setStringParser } from '@strudel/core';
import { mini } from '@strudel/mini';
setStringParser(mini);
```

没有 `setStringParser` 时，`note('c4 e4')` 会把字符串当作不透明字面量，
而不是解析 mini-notation。这一次调用就是规格担心的全部「transpiler 依赖」（§8.1）。

## 2. Pattern 查询

`Pattern#queryArc(startCycle, endCycle)` 在无头环境下返回 `Hap` 对象：

```
note("c4 e4 g4 b4").queryArc(0, 1)
  whole=[0,0.25]  value={"note":"c4"}
  whole=[0.25,0.5] value={"note":"e4"}
  ...
```

已验证可用：`[c4,e4,g4]` 的复音、`~` 休止、`bd(3,8)` 的 Euclid 节奏，
以及 `.s()` 参数链式调用。

cycle 分数通过 `valueOf()` 比较且保持精确，满足「内部保留分数精度」的要求（§7.5）。

## 3. 通过 `node-web-audio-api` 离线渲染

superdough 会注册音色，但构造节点时用的是**浏览器全局对象**
（`GainNode`、`ChannelMergerNode` 等）。`node-web-audio-api` 把这些作为类导出。
把它们注入 `globalThis` 即可：

```js
import * as nwaa from 'node-web-audio-api';
for (const [k, v] of Object.entries(nwaa)) {
  if (/^[A-Z]/.test(k) && globalThis[k] === undefined) globalThis[k] = v;
}
```

之后 `OfflineAudioContext` 能正确渲染 superdough 输出：注册一个 440 Hz、
增益 0.2 的正弦，测得的峰值为 **0.1969**。

## 4. 效果器链

完整效果链可以在单个离线上下文中渲染：

```js
note('c4 e4 g4 b4').s('sawtooth').lpf(1200).delay(0.3).delaytime(0.25).room(0.4).gain(0.5)
```

结果：峰值 0.2021，全部采样有限，最后一个音符之后仍有混响/延迟尾音。
纯滤波也已独立验证（峰值 0.3033）。

### 注意事项 —— 无头环境的三个必要条件

1. **需要 `window` 与 `document` 兼容层。** superdough 与 `@strudel/pattern`
   在 import 时会探测 `window.addEventListener` 和 `document.addEventListener`，
   superdough 还会把混响的临时状态挂在 `window` 上。两个极小的 emitter 桩即可
   （见 `packages/audio/src/headless/dom-shim.ts`）。
   这正是规格预想到的「小规模适配」（§10.3）。
2. **每次渲染一个独立进程。** superdough 在模块作用域按上下文缓存效果器节点。
   在同一进程里用**第二个**上下文调 `setAudioContext()` 会抛
   `Attempting to connect nodes from different contexts`；渲染之后再绑会抛
   `InvalidStateError`。**因此渲染必须用全新进程或全新 worker。**
   这是发现的最重要的一条架构约束。
3. **效果器必须在 `startRendering()` 之前排好。** 离线上下文一旦开始渲染，
   时钟就推进到整个渲染长度的末尾，所以所有调度必须提前完成
   （这恰好就是 Render Plan 提供的东西）。

## 5. 采样播放

`ctx.decodeAudioData()` 在无头环境下可以处理 WAV 数据。superdough 内部的
`audioBuffers` 缓存**没有**从主入口导出，所以 MusicKit 自己注册采样器
（`registerSound` + `AudioBufferSourceNode`），而不是依赖
`samples()`/`loadBuffer`。已验证：0.5 秒 220 Hz WAV 解码并以峰值 0.2828 回放。

## 6. 随机

`withSeed(seed, pattern)` 产生稳定结果：`seed42` 重复查询得到相同事件列表，
`seed99` 则不同。满足「固定种子与依赖下可复现」的要求（§21）。

（后续发现：Strudel 原生的 `withSeed` 第一个参数是**函数**，传数字会静默产生
空 pattern。MusicKit 的封装对此做了规整，并加了回归测试。）

## 7. WAV 编码

24-bit PCM 立体声编码器在验证阶段通过（44.1 kHz、2 秒、529,244 字节）。
正式实现位于 `@musickit/renderer/src/wav.ts`，带 RIFF 头与钳制处理。

---

## 架构层面的影响

这些发现对实施计划产生了具体调整：

| 发现 | 影响 |
|---|---|
| 不需要浏览器 | CLI 在进程内渲染——渲染路径**不依赖 Playwright**。Playwright 只在 Studio 端到端测试里还有价值 |
| 每进程一个上下文 | CLI 渲染跑在 **worker/子进程**里；API 必须把 `renderToBuffer()` 做成一次性操作 |
| 需要 `window`/`document` 兼容层 | 隔离在单独的 `headless/` 模块里，浏览器构建永不 import 它 |
| superdough 采样缓存未导出 | 采样注册与解码由 MusicKit 自己负责 |
| 所有调度必须在渲染前完成 | 印证规格的 **Render-first** 架构（§10.1）不只是方便，而是正确选择 |

## 与规格 §10.3 / §13.5 的偏离

规格建议 (a) 用 Playwright 驱动无头 Chromium 做 CLI 渲染，
(b) 验证 `OfflineAudioContext` 是否可适配。验证结果表明离线渲染在 Node 里
原生可用，比驱动 Chromium **更简单、更快、更确定**。
Studio 仍然运行在浏览器里，并通过浏览器兼容的抽象复用同一个渲染器，
所以依然是**一套音频引擎，而不是两套**。
