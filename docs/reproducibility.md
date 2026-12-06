# 可复现性

## 保证可复现

**Render Plan 完全确定。** 固定作品与种子后，以下内容每次运行、每台机器一致：

- 音乐事件的集合与顺序
- 每个事件的起始 cycle、时值、音高、增益与参数
- `revision` 哈希
- MIDI 导出（逐字节一致）

**种子化随机稳定。** `@musickit/strudel` 的 `withSeed(42, ...)` 每次产出相同的
事件列表。裸 Strudel 的 `withSeed` 只接受函数，传数字会静默产生空 pattern
（见 `packages/strudel/src/seed.ts`）。

## 不保证逐字节一致

**渲染的 WAV 每次不同。** 实测：同一 revision 渲染两次，约 1210 万数据字节中
约 1150 万不同，峰值在 −1.73 与 −2.51 dBFS 之间浮动。

根因：superdough 用 `Math.random()` 生成混响脉冲响应
（`superdough/dist/index.mjs:557`，`generateReverb`）。使用 `.room()`、
`.roomsize()` 或带反馈的 `.delay()` 的作品都继承这一性质。

### 应对方式

1. **按容差比较。** 峰值/RMS 相差 1 dB 以内、事件列表完全相同，即为有效回归测试。
   字节比较无意义。
2. **严格场景避免 `.room()`/`.delay()`。** 干声作品只剩浮点求和顺序的差异。
3. **以 Render Plan 为记录载体。** WAV 是派生产物。

## 对测试的影响

`packages/renderer/test/render.test.ts` 断言音乐属性（可听、数值有限、
时长、事件数），不断言精确采样值。字节相等断言必然 flaky。
