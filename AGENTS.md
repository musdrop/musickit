# AGENTS.md

本文件说明如何**开发 MusicKit 框架本身**。

> 如果你要找的是「如何在用户项目里写音乐」，那在
> [`templates/basic/AGENTS.md`](templates/basic/AGENTS.md)——它会随脚手架
> 复制到每个用户项目里。两者目的完全不同，不要混用。

MusicKit 是一个让 Coding Agent 创作音乐的框架。**构建产物是音频**，所以
「能编译」不等于「能用」——必须实际渲染并检查声音。

---

## 五分钟上手

```bash
pnpm install
pnpm verify      # typecheck → 测试 → 构建 → 渲染冒烟 → 脚手架端到端
```

`pnpm verify` 是唯一的健康检查命令，CI 跑的也是它，约 30 秒。
**提交前必须通过。**

---

## 仓库结构

```
packages/
  core/            作品类型、校验、时间单位（不依赖任何引擎）
  strudel/         ← 唯一允许知道 Strudel Pattern/Hap 的地方
  audio/           无头 Web Audio 引导、采样、分析原语
  renderer/        离线渲染、WAV 编码、分轨 worker
  analyzer/        纯 WAV 解码 + 符号/音频分析
  studio/          Web 界面（React + Vite）+ 服务端
  cli/             命令行
  create-musickit/ 脚手架（纯 JS，无构建步骤）
templates/         用户项目模板（4 个）
examples/          示例项目（3 个）
types/             Strudel / superdough 的类型声明（它们不自带）
docs/              设计决策与实测结论
skills/musickit/   Agent Skill 与深页参考
scripts/           构建、验证、发布
```

---

## 必须先知道的六件事

这些都是**实测得出的**，不是从文档抄的。违反任意一条都会产生难以排查的故障。

### 1. 一个进程只能渲染一次

superdough 按 `AudioContext` 缓存效果器节点，绑定后无法换新的。第二次渲染会抛
`Attempting to connect nodes from different contexts`，渲染后重绑会得到静音。

**所以分轨渲染必须每次开新进程。** `packages/renderer/src/render-worker.ts`
就是干这个的。不要「优化」掉它。

### 2. Strudel 的 `withSeed` 要传函数

```ts
withSeed(42, pat)        // ✗ 数字：静默返回空 pattern，不报错
withSeed(() => 42, pat)  // ✓ 函数
pat.seed(42)             // ✓ 也可以
```

我们的封装 `@musickit/strudel` 的 `withSeed` 接受数字。测试
`test/seed.test.ts` 锁定了这个陷阱。

### 3. `arrange()` 里有休止符会静音整个 pattern

```ts
arrange([8, s('~'), 4, note('c5'), 4, s('~')])   // ✗ 全部 16 小节都是零事件
```

只要任一段是 `s('~')` 或 `silence`，**整个** pattern 返回零事件，且不报错。
要给段落开关某条轨，用 `.mask('<0 0 1 1>')`（每个值一小节）。

测试 `test/arrangement.test.ts` 锁定了这个行为。

### 4. `gainDb` 与 pattern 的 `.gain()` 相乘

```
最终增益 = dbToGain(track.gainDb) × (pattern .gain() ?? 1)
```

两者是乘法关系。而且**三音和弦的峰值比单音高约 9.5 dB**。
调音量必须靠测量，不能靠猜：

```bash
pnpm musickit render <id> --stems
pnpm musickit analyze out/stems/piano.wav --json
```

详见 [docs/mixing.md](docs/mixing.md)。

### 5. WAV 渲染不可逐字节复现

superdough 用 `Math.random()` 生成混响脉冲响应
（`superdough/dist/index.mjs:557`）。用了 `.room()` 或 `.delay()` 的作品，
每次渲染的字节都不同。

**Render Plan 是完全确定的**，事件列表逐字节稳定。写回归测试时断言事件或
音频属性（峰值/时长/是否削波），绝不断言哈希。
详见 [docs/reproducibility.md](docs/reproducibility.md)。

### 6. Studio 重新编译必须开子进程

ESM 按 URL 缓存模块。给入口 URL 加时间戳**无效**，因为入口内部
`import './compositions/song.ts'` 的子模块 URL 没变，仍是缓存。

表现为：改了代码界面不更新，写坏了也不报错。

唯一可靠的解法是让加载发生在全新的模块图里，即子进程。见
`packages/cli/src/project.ts` 的 `loadCompiledInChild()`。
详见 [docs/studio.md](docs/studio.md)。

---

## 跨包依赖的规则

包的 `exports` 指向 `dist/`（发布需要），但开发时有三处绕开：

| 场景 | 机制 | 位置 |
| --- | --- | --- |
| 类型检查 | `paths` 映射到 src | `tsconfig.typecheck.json` |
| 测试 | vitest alias 到 src | `vitest.shared.ts` |
| 构建 | 拓扑顺序 + 各包 `build` 脚本 | `scripts/build.mjs` |

**不要把这些 paths 加到 `tsconfig.base.json`**：build 配置会继承它，
映射到别的包的 `src` 会让文件落在 `rootDir` 之外，导致 emit 失败。

测试必须跑源码而不是 `dist`，否则会出现「改了源码，测试还绿」的假象。
验证方法：删掉所有 `dist` 后跑 `pnpm test`，应当全绿。

---

## 常见任务

### 改某个包的逻辑

```bash
cd packages/strudel
pnpm test          # 只跑这个包
```

跨包改动要先 `pnpm build`，因为运行时解析走 `dist/`。

### 新增 CLI 命令

1. 在 `packages/cli/src/commands/` 新建模块
2. 在 `packages/cli/src/index.ts` 注册
3. **必须支持 `--json`**：JSON 模式下 stdout 只能有结构化结果
4. 加测试

`--json` 的契约见 [skills/musickit/references/cli.md](skills/musickit/references/cli.md)。

### 新增模板

1. 在 `templates/<name>/` 建项目骨架
2. `package.json` 必须命名为 `package.json.tmpl`（否则 pnpm 会把它当 workspace 成员）
3. 同步 `packages/create-musickit/src/scaffold.js` 的 `TEMPLATES` 表
4. **实测渲染**：`node scripts/scaffold-check.mjs --template <name>`

模板不渲染通过就不算完成。

### 新增包

1. **加入 `scripts/package-order.mjs` 的 `ORDER`**（按依赖顺序，
   被依赖的排在前面）。这是唯一的顺序来源，build / pack / publish /
   version / release-check 五个脚本都从它读。
   漏加会立刻报错，不会等到发布才炸。
2. 若它直接分发 JS 源码无需编译，加入同文件的 `NO_BUILD`
3. 若被 `@musickit/cli` 依赖，加入 `packages/create-musickit/src/scaffold.js`
   的 `DEFAULT_PACKAGE_NAMES`——否则脚手架装出来的项目会缺依赖
4. 若被其他包的测试导入，加入 `vitest.shared.ts` 的 alias
5. 包名要符合 tarball 命名规则：`@scope/name` → `scope-name-<版本>.tgz`，
   无 scope 的 `name` → `name-<版本>.tgz`。`release-check.mjs` 按此匹配

---

## 命令

```bash
pnpm verify            # 全量验证（提交前必跑）
pnpm verify --fast     # 只跑 typecheck + 测试
pnpm typecheck
pnpm test
pnpm build
pnpm release:check     # 打包装到干净项目并导入验证
pnpm scaffold:check    # 脚手架端到端
pnpm pack              # 打包到 .release/
```

发布流程见 [docs/releasing.md](docs/releasing.md)。

---

## 硬性约束

- **不要提交** `dist/`、`out/`、`.release/`、`.musickit/cache/`、`node_modules/`
- **不要在仓库根创建临时测试项目**，用 `$env:TEMP`
- **不要新增依赖**而没有理由——技术栈刻意保持精简
- **不要在 `tsconfig.base.json` 加 `paths`**
- **不要用 WAV 哈希做回归测试**
- **不要把 `npm publish` 用于发布**：只有 `pnpm publish` 会重写 `workspace:*`，
  `npm` 产出的 tarball 装不上

---

## 文档在哪

| 内容 | 位置 |
| --- | --- |
| 用户项目怎么写音乐 | [templates/basic/AGENTS.md](templates/basic/AGENTS.md) |
| Composition API 全字段 | [skills/musickit/references/composition-api.md](skills/musickit/references/composition-api.md) |
| Strudel 模式与陷阱 | [skills/musickit/references/strudel-patterns.md](skills/musickit/references/strudel-patterns.md) |
| 曲式与段落 | [skills/musickit/references/arrangement.md](skills/musickit/references/arrangement.md) |
| CLI 契约与 JSON 格式 | [skills/musickit/references/cli.md](skills/musickit/references/cli.md) |
| 混音实测数据 | [docs/mixing.md](docs/mixing.md) |
| 可复现性边界 | [docs/reproducibility.md](docs/reproducibility.md) |
| Studio 架构与热更新 | [docs/studio.md](docs/studio.md) |
| Phase 0 技术验证 | [docs/phase-0-validation.md](docs/phase-0-validation.md) |
| 本地开发与脚手架测试 | [docs/local-development.md](docs/local-development.md) |
| 许可义务 | [docs/licensing.md](docs/licensing.md) |
| 发布流程 | [docs/releasing.md](docs/releasing.md) |
| 上线清单（平台注册） | [docs/go-live.md](docs/go-live.md) |

---

## 提交前自查

```
[ ] pnpm verify 通过
[ ] 没有提交产物目录
[ ] 新增行为有测试
[ ] 新发现的陷阱已同时写进本文档和测试
[ ] 改了 API 或行为，CHANGELOG 已更新
```
