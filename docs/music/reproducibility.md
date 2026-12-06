# 可复现性

## 确定的部分

**Render Plan 完全确定。** 固定作品与种子后，每次运行、每台机器都一致：事件的集合
与顺序、每个事件的 cycle / 时值 / 音高 / 增益 / 参数、`revision` 哈希，以及 MIDI
导出（逐字节一致）。

`@musickit/strudel` 的 `withSeed(42, ...)` 每次产出相同的事件列表。

## 不确定的部分

**渲染的 WAV 每次不同。** 实测：同一 revision 渲染两次，约 1210 万数据字节中约
1150 万不同，峰值在 −1.73 与 −2.51 dBFS 之间浮动。根因是 superdough 用
`Math.random()` 生成混响脉冲响应（`superdough/dist/index.mjs:557`，
`generateReverb`）。用了 `.room()`、`.roomsize()` 或带反馈的 `.delay()` 的作品都
继承这一性质。

### 应对

1. **按容差比较。** 峰值/RMS 相差 1 dB 以内、事件列表完全相同，即为有效回归测试。
2. **严格场景避免 `.room()` / `.delay()`**，干声作品只剩浮点求和顺序的差异。
3. **以 Render Plan 为记录载体**，WAV 是派生产物。

`packages/renderer/test/render.test.ts` 断言音乐属性（可听、数值有限、时长、事件
数），不断言精确采样值。
