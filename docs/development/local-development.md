# 本地开发

框架自身的开发流程。音乐创作的流程见
[skills/musickit/references/workflow.md](../../skills/musickit/references/workflow.md)。

## 基本流程

```bash
npm install
npm run verify
```

`npm run verify` 执行完整的健康检查，CI 运行同一脚本：

```
typecheck → tests → docs → 冒烟渲染
```

各步骤可单独运行：

| 命令 | 作用 |
| --- | --- |
| `npm run typecheck` | 类型检查（全仓库一份 tsconfig） |
| `npm test` | 单元测试（根 vitest 配置，源码直连） |
| `npm run check:docs` | 文档链接、命令一致性、过期表述、语气 |
| `node scripts/render-all.mjs` | 渲染**每个**作品并断言无静音、无削波 |
| `npm run verify -- --fast` | 跳过渲染冒烟，只跑前三步 |
| `npm run clean` | 删除 `out/` 与 `.musickit/cache/` |

`render-all.mjs` 与 `verify` 的冒烟渲染不同：冒烟只证明渲染链路没断，
`render-all` 逐个作品断言音频属性——某个作品的 pattern 静默或增益过低时，
只有它能发现。CI 单独跑这一步。

## 没有构建步骤

包的 `exports` 直接指向 `src/index.ts`，Node 22+ 原生执行 TypeScript，
npm workspaces 把 `@musickit/*` 链接到各自目录。因此：

- 改了源码**立即**生效，不需要先构建
- 类型检查、测试、运行时用的是同一份源码，不存在产物漂移
- 没有 `dist/`、没有 `paths` 映射、没有 per-package vitest alias

跨包改动之后如果是新加的包，跑一次 `npm install` 重建链接即可。

## 用仓库里的作品验证改动

`works/` 下的作品就是最方便的验证素材。8 轨的 `works/midnight-drive/`
覆盖面最广：

```bash
npm run check
npm run inspect -- midnight-drive/main --symbolic
npm run render -- midnight-drive/main --stems
npm run analyze -- out/midnight-drive/main.wav
```

想验证某个具体行为时，新增一个临时作品目录最省事——不需要改任何注册表，
删掉目录即清理干净。放在 `$TEMP` 下或 `_` 前缀目录则不会进入作品列表。

## 冒烟渲染

`npm run verify` 最后一步真的渲染 `midnight-drive/main` 并断言产出了 WAV。
这是唯一能证明「音频能出来」的检查：绿色测试套件不证明这一点，渲染链路上的
任何一处断掉，测试都可能仍然通过。

## 常见问题

**报 `libpipewire-0.3.so.0: cannot open shared object file`**

Linux 缺少 `node-web-audio-api` 的原生依赖：

```bash
sudo apt-get install -y libasound2t64 libpipewire-0.3-0 libjack-jackd2-0
```

**报「无法从 @musickit/renderer 定位渲染 worker」**

workspace 链接缺失。跑 `npm install`。

**改了作品代码，Studio 没更新**

Studio 通过子进程重新加载项目，因为 ESM 按 URL 缓存模块，给入口 URL 加
时间戳无法让子模块重新执行。确认改的是 `works/<work>/` 下的文件——监听只覆盖
这些目录。详见 [studio.md](studio.md)。

**测试通过但运行时行为不同**

测试与运行时都直接导入源码。若两者不一致，多半是某个包里出现了多余的
`dist/` 目录被意外解析到，删掉它。
