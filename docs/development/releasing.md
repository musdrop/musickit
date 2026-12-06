# 发布

MusicKit 通过 Git 仓库分发，不走 npm。仓库本身就是可用的模板，所以发布意味着
给仓库打一个经过验证的标签。

## 发布前

```bash
git status --porcelain          # 输出应为空
npm install
npm run verify                  # typecheck → 测试 → 文档 → 冒烟渲染
```

`npm run verify` 通过是唯一的前置条件。它内部的冒烟渲染真的产出了一个 WAV，
这比「测试全绿」更能说明音频链路没断。

## 打标签

```bash
git tag -a v0.2.0 -m "v0.2.0"
git push origin v0.2.0
```

然后在 GitHub 上基于该标签创建 Release，把 `CHANGELOG.md` 里对应版本的条目
作为说明。

## 版本策略

所有包共用同一版本号。`1.0.0` 之前的 minor 版本可能包含破坏性变更，
patch 版本不应包含。

破坏性变更包括：`Composition` / `Track` / `Section` 字段变动、
`works/` 布局或入口约定变动、CLI 命令或 `--json` 结构变动。
这些都应当写进 `CHANGELOG.md` 并升 minor。

## 分发方式

框架各包是 workspace 内的私有包（`"private": true`），不发布到 npm。
使用者通过 git clone、Fork、GitHub Template 或 Git Release 获取仓库，
各方式的取舍见 [README 的获取方式一节](../../README.md#获取方式)。
仓库里没有自动升级系统。
