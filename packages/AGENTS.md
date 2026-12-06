# Framework Development Guidelines

MusicKit 为开放式代码音乐创作提供基础设施。

## 核心职责

发现并加载作品、组织 Composition 与逻辑轨道、支持播放与渲染、提供**如实**的可视化、
暴露诊断与工具。

## 创作能力

**不要给可用的音乐技术引入没必要的限制。**

- 优先暴露底层能力，而不是构建封闭的操作白名单。
- 不要要求每个声音都必须能表达成 MIDI、离散音符事件或预定义 Strudel 模式。
- 可视化的限制不得阻止本来可播放的音频被使用。

具体地：`@musickit/strudel` 整包重导出 `@strudel/core`，仅 `withSeed` 被覆盖
（裸版本只接受函数）。不要退回手挑的函数清单——那会让人误以为框架只支持那些。

## 兼容性

框架改动不应仅仅因为某个作品用了非常规手法就让该作品失效。

## 技术约束

以下都是实测结论，违反任意一条都会产生难排查的故障。

1. **一个进程只能渲染一次。** superdough 按 `AudioContext` 缓存效果器节点，第二次
   渲染抛 `Attempting to connect nodes from different contexts`。
   `packages/renderer/src/render-worker.ts` 与 CLI 的 worker 调用正是为此存在。
2. **跨包导入直接用源码。** 包的 `exports` 指向 `src/index.ts`，Node 22+ 原生执行
   TypeScript，全仓库没有构建步骤。不要重新引入 `dist/`、`paths` 映射或 vitest
   alias——那会让「改了源码测试还绿」重新出现。
3. **不要用 WAV 哈希做回归测试。** superdough 用 `Math.random()` 生成混响脉冲响应。
   断言事件列表或音频属性。见 [reproducibility.md](../docs/music/reproducibility.md)。
4. **`works/` 不能被框架代码反向依赖。** 框架不认识具体作品。

## 开发方式

```bash
npm install
npm run verify      # typecheck → 测试 → 文档 → 冒烟渲染
node scripts/render-all.mjs   # 逐作品断言音频，CI 单独跑
```

新增**包**时才需要改框架结构：

1. 建 `packages/<name>/`，`package.json` 的 `exports` 指向 `src/index.ts`。
2. 被依赖的包在 `dependencies` 里写 `"@musickit/<name>": "*"`。
3. 跑 `npm install` 重建 workspace 链接。

新增**作品**不需要改框架，见 [`works/AGENTS.md`](../works/AGENTS.md)。

## 测试原则

- 断言行为，不断言字节。
- 每个已知陷阱都要有回归测试与文档，陷阱清单见
  [pitfalls.md](../skills/musickit/references/pitfalls.md)。
- 名字精确到能看懂在测什么。
