# 本地开发

框架自身的开发流程，以及验证脚手架产物的方法。

## 基本流程

```bash
pnpm install
pnpm verify
```

`pnpm verify` 执行完整的健康检查，CI 运行同一脚本，耗时约 30 秒：

```
typecheck → tests → docs → build → 渲染冒烟 → 脚手架端到端
```

各步骤可单独运行：

| 命令 | 作用 |
| --- | --- |
| `pnpm typecheck` | 类型检查（无需先构建） |
| `pnpm test` | 单元测试 |
| `pnpm check:docs` | 文档链接与命令一致性 |
| `pnpm build` | 按依赖顺序构建全部包 |
| `pnpm scaffold:check` | 脚手架端到端验证 |

## 基于示例项目开发

`examples/multitrack-song/` 是完整的 8 轨作品，适合快速验证改动：

```bash
cd examples/multitrack-song
node ../../packages/cli/bin/musickit.js check
node ../../packages/cli/bin/musickit.js render midnight-drive --stems
```

CLI 优先使用 `packages/cli/dist/`，该目录不存在时回退到 `src/`，
因此修改源码后无需每次构建。**涉及跨包改动时必须先 `pnpm build`**，
运行时解析走 `dist/`。

## 验证脚手架产物

脚手架生成的项目是用户实际获得的内容，需要独立验证。
三种方式，可靠性依次递增。

### 方式一：仅生成文件

```bash
node packages/create-musickit/bin/create-musickit.js /tmp/test-project --skip-install
```

只写入文件，不安装依赖。可检查模板内容与 `package.json` 是否正确，
但无法发现依赖安装失败、包路径错误或 CLI 无法运行。

### 方式二：链接本地 monorepo

```bash
node packages/create-musickit/bin/create-musickit.js /tmp/test-project --local .
```

依赖通过 `file:` 指向 `packages/*`。修改框架代码后无需重新打包，
适合迭代开发。

**该方式会掩盖发布问题。** `file:` 指向包目录，绕过以下机制：

- `files` 字段 —— 应发布但被排除的文件无法发现
- `exports` 映射 —— 入口路径错误无法发现
- 依赖版本重写 —— `workspace:*` 未替换无法发现

方式二通过不代表发布产物可用。

### 方式三：安装打包产物

```bash
node scripts/pack.mjs --clean
node packages/create-musickit/bin/create-musickit.js /tmp/test-project --tarball .release

cd /tmp/test-project
npm run check
npm run render
```

该方式使用 `pnpm pack` 的产物，与 `npm publish` 上传的内容完全一致。

前两种方式无法发现的发布问题，只有该方式能覆盖：

| 问题 | 仅方式三可发现的原因 |
| --- | --- |
| `main` 指向不存在的 `src/` | `file:` 链接直接读取源码，不经过 `exports` |
| tarball 中 `workspace:*` 未重写 | 链接模式不产生 tarball |
| 脚手架漏装依赖 | 只有实际执行 `npm install` 才会解析依赖图 |

### 自动化验证

```bash
pnpm scaffold:check
```

封装方式三的完整流程：打包 → 创建项目 → 执行 `check`/`render`/`export`
→ 断言音频非静音且无削波 → 清理临时目录。

## 发布流程

```bash
pnpm verify
node scripts/version.mjs 0.2.0
pnpm scaffold:check
pnpm release:dry-run
pnpm release
```

完整说明见 [releasing.md](releasing.md)。

## 常见问题

**修改框架源码后示例项目无变化**

运行时解析走 `dist/`，需先 `pnpm build`。类型检查与测试走源码，
不受影响。

**`create-musickit` 找不到模板**

模板位于仓库根 `templates/`，打包时复制到
`packages/create-musickit/templates/`。直接运行源码时回退到仓库根目录。
报错说明 `pnpm pack` 未执行或复制失败。

**生成的项目报「找不到 render worker」**

worker 路径依赖 `@musickit/renderer` 的 `./worker` 导出。
`--local` 模式下若未构建 renderer 会失败，需先 `pnpm build`。

**能否用 `npm link`**

可以，但不适合作为发布前验证手段，理由同方式二——绕过了包边界。
