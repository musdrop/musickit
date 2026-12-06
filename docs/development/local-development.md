# 本地开发

框架自身的开发流程。音乐创作流程见
[skills/musickit/references/workflow.md](../../skills/musickit/references/workflow.md)。

## 基本流程

```bash
npm install
npm run verify      # typecheck → 测试 → 文档 → 冒烟渲染
```

CI 运行同一脚本。各步骤可单独运行：

| 命令 | 作用 |
| --- | --- |
| `npm run typecheck` | 类型检查（全仓库一份 tsconfig） |
| `npm test` | 单元测试（根 vitest 配置，源码直连） |
| `npm run check:docs` | 文档链接、命令一致性、过期表述、语气 |
| `node scripts/render-all.mjs` | 渲染**每个**作品并断言无静音、无削波 |
| `npm run verify -- --fast` | 跳过渲染冒烟 |
| `npm run clean` | 删除 `out/` 与 `.musickit/cache/` |

两种渲染检查的分工：`verify` 的冒烟渲染只证明**渲染链路没断**；
`render-all.mjs` 逐个作品断言音频属性——某个作品的 pattern 静默或增益过低时，
只有它能发现。CI 单独跑这一步。

## 没有构建步骤

包的 `exports` 直接指向 `src/index.ts`，Node 22+ 原生执行 TypeScript，npm workspaces
把 `@musickit/*` 链接到各自目录。因此改了源码立即生效，类型检查、测试、运行时用的是
同一份源码，不存在产物漂移。新增包后跑一次 `npm install` 重建链接。

## 用作品验证改动

`works/midnight-drive/` 有 8 轨，覆盖面最广：

```bash
npm run check
npm run inspect -- midnight-drive/main -- --symbolic
npm run render -- midnight-drive/main --stems
npm run analyze -- out/midnight-drive/main.wav
```

要验证某个具体行为，新增临时作品目录最省事：不需要改任何注册表，删掉目录即清理干净。
`_` 前缀目录不会进入作品列表。

## 常见问题

**`libpipewire-0.3.so.0: cannot open shared object file`**

Linux 缺少 `node-web-audio-api` 的原生依赖：

```bash
sudo apt-get install -y libasound2t64 libpipewire-0.3-0 libjack-jackd2-0
```

**「无法从 @musickit/renderer 定位渲染 worker」**

workspace 链接缺失，跑 `npm install`。

**改了作品代码，Studio 没更新**

确认改的是 `works/<work>/` 下的文件——监听只覆盖这些目录。机制见
[studio.md](studio.md)。

**测试通过但运行时行为不同**

两者都直接导入源码。若不一致，多半是某个包里有多余的 `dist/` 目录被意外解析到，
删掉它。
