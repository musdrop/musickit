# 本地开发与测试

本文说明两件事：

1. **你（维护者）怎么在本地开发这个框架**
2. **怎么测试脚手架创建出来的项目**——也就是别人用 `npx create-musickit` 之后会拿到什么

第 2 点是你问的核心问题，直接看下面的「三种测试方式」。

---

## 一、开发框架本身

```bash
pnpm install
pnpm verify      # typecheck → 测试 → 构建 → 渲染冒烟测试
```

`pnpm verify` 是唯一的健康检查命令，CI 跑的是同一个脚本。约 15 秒。

单独跑：

```bash
pnpm typecheck   # 类型检查（不需要先构建）
pnpm test        # 120 个测试
pnpm build       # 按依赖顺序构建 6 个包
```

### 直接改示例项目

`examples/multitrack-song/` 是一个完整的 8 轨作品，用它快速验证改动：

```bash
cd examples/multitrack-song
node ../../packages/cli/bin/musickit.js check
node ../../packages/cli/bin/musickit.js render midnight-drive --stems
```

CLI 会优先用 `packages/cli/dist/`，没有 dist 时自动回退到 `src/`，所以改完源码
不必每次构建。**但涉及跨包改动时要先 `pnpm build`**，因为运行时解析走的是
`dist/`。

---

## 二、测试脚手架产物（重点）

你真正想知道的是：**别人运行 `npx create-musickit my-music` 会得到什么？能用吗？**

有三种测试方式，可靠程度递增。**发布前必须做第 3 种。**

### 方式 1：只看生成的文件（最快，最不可靠）

```bash
node packages/create-musickit/bin/create-musickit.js /tmp/test-project --skip-install
```

只写文件不装依赖。能检查模板内容、`package.json`、`AGENTS.md` 对不对，
但**无法发现依赖装不上、包路径错误、CLI 跑不起来**这类问题。

### 方式 2：链接本地 monorepo（开发时常用）

```bash
node packages/create-musickit/bin/create-musickit.js /tmp/test-project --local .
```

依赖用 `file:` 指向 `packages/*`。好处是改了框架代码不用重新打包，
生成的项目的立刻反映最新修改。

**但它会掩盖发布问题。** 因为 `file:` 指向包目录，绕过了：

- `files` 字段（该发布的文件可能被漏掉）
- `exports` 映射（发布后入口可能指错）
- 依赖版本重写（`workspace:*` 可能没被替换）

所以方式 2 通过 ≠ 发布出去能用。

### 方式 3：安装打包产物（发布前必做）

```bash
# 1. 打包所有包到 .release/
node scripts/pack.mjs --clean

# 2. 从 tarball 创建项目
node packages/create-musickit/bin/create-musickit.js /tmp/test-project --tarball .release

# 3. 真正跑一遍
cd /tmp/test-project
npm run check
npm run render
npm run verify
```

方式 3 走的是**和真实发布完全相同的路径**：`pnpm pack` 产出的 tarball，
和 `npm publish` 上传的是同一份东西。它能发现方式 2 发现不了的所有问题
——事实上本文档里记录的三个发布 bug 全是这样发现的：

| 发现的问题 | 只有方式 3 能发现的原因 |
| --- | --- |
| `main` 指向不存在的 `src/` | `file:` 链接直接读源码，不看 `exports` |
| tarball 里 `workspace:*` 未重写 | 链接模式不产生 tarball |
| 脚手架只装了 3 个包，CLI 缺依赖 | 只有真正 `npm install` 才解析依赖图 |

### 快速一键验证（推荐日常用）

```bash
node scripts/scaffold-check.mjs
```

它会自动打包 → 创建临时项目 → 跑 `check` 和 `render` → 校验音频非静音无削波
→ 清理临时目录。相当于方式 3 的自动化版本。

---

## 三、发布流程

```bash
pnpm verify                      # 全部检查
node scripts/version.mjs 0.2.0   # 所有包同步升版
node scripts/scaffold-check.mjs  # 脚手架端到端验证
node scripts/publish.mjs --dry-run
node scripts/publish.mjs         # 真正发布
```

详见 [releasing.md](releasing.md)。

---

## 四、常见问题

**Q：改了框架源码，示例项目没生效？**

运行时解析走 `dist/`，先 `pnpm build`。只有 typecheck 和测试走源码。

**Q：`create-musickit` 找不到模板？**

模板在仓库根 `templates/`，打包时会复制进 `packages/create-musickit/templates/`。
用 `--local` 或直接跑源码时，会回退到仓库根的模板目录。若报错，说明
`node scripts/pack.mjs` 没跑过或复制失败。

**Q：生成的项目的 CLI 报「找不到 render worker」？**

worker 路径解析依赖 `@musickit/renderer` 的 `./worker` 导出。如果用的是
`--local` 模式且没构建 renderer，会找不到。先 `pnpm build`。

**Q：能不能直接用 `npm link`？**

可以，但不推荐作为发布前验证手段，理由同方式 2——它绕过了包边界。
