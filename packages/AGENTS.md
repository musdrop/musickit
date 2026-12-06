# Framework Development Guidelines

MusicKit 为开放式代码音乐创作提供基础设施。

## 核心职责

- 发现并加载 `works/` 下的音乐作品
- 组织 Composition 与逻辑轨道
- 支持播放与渲染
- 提供**如实**的音乐可视化
- 暴露诊断信息与有用的工具

## 创作能力

**不要给可用的音乐技术引入没必要的限制。**

- 优先暴露底层能力，而不是构建封闭的操作白名单。
- 不要要求每个声音都必须能表达成 MIDI、离散音符事件或预定义 Strudel 模式。
- 可视化的限制不得阻止本来可播放的音频被使用。

具体地：`@musickit/strudel` 整包重导出 `@strudel/core`，只有 `withSeed` 被
覆盖（裸版本只接受函数）。不要退回到手挑的函数清单，那会让人误以为框架只
支持那些函数。

## 开发规则

- 尽量保留现有 API。
- 复用现有引擎实现。
- 作品专属的创作代码不要进框架内部，除非有意提升为可复用特性。
- 只在解决真实集成需求时增加扩展点。
- 测试播放、渲染与兼容性。

## 兼容性

框架改动不应仅仅因为某个作品用了非常规手法就让该作品失效。

## 这个仓库的技术约束

以下都是实测结论，违反任意一条都会产生难排查的故障。细节见
[`docs/development/`](../docs/development/)。

1. **一个进程只能渲染一次。** superdough 按 `AudioContext` 缓存效果器节点，
   第二次渲染抛 `Attempting to connect nodes from different contexts`。
   `packages/renderer/src/render-worker.ts` 与 CLI 的 worker 调用就是为此存在。
2. **跨包导入直接用源码。** 包的 `exports` 指向 `src/index.ts`，Node 22+ 原生
   执行 TypeScript，全仓库没有构建步骤。不要重新引入 `dist/`、`paths` 映射或
   vitest alias——那会让「改了源码测试还绿」重新出现。
3. **不要用 WAV 哈希做回归测试。** superdough 用 `Math.random()` 生成混响脉冲
   响应。断言事件列表或音频属性，不要断言字节。
4. **测试必须跑源码。** 根目录 `vitest.config.ts` 直接从源码导入。
5. **`works/` 不能被框架代码反向依赖。** 框架不认识具体作品。

## 开发方式

```bash
npm install
npm run verify      # typecheck → 测试 → 文档检查 → 冒烟渲染
```

新增作品不需要改框架。新增**包**才需要：

1. 建 `packages/<name>/`，`package.json` 的 `exports` 指向 `src/index.ts`。
2. 被依赖的包先加进根 `package.json` 的 `workspaces`（`packages/*` 已覆盖）。
3. 在依赖它的包的 `dependencies` 里写 `"@musickit/<name>": "*"`。
4. 跑 `npm install` 重建链接。

## 测试原则

- 断言行为，不断言字节。
- 每个已知陷阱都要有回归测试与文档。
- 名字精确到能看懂在测什么。
