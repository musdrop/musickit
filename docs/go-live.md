# 上线清单

这份文档列出**必须在外部平台完成、代码里改不了**的事项，以及对应的代码位置。

当前占位状态：GitHub 用户名 `musdrop`、npm 用户名 `musdrop`、
仓库 `github.com/musdrop/musickit`、包名 `@musickit/*`。

---

## 一、GitHub 仓库

### 1.1 创建仓库

代码已经在本地 git 仓库里（有完整提交历史）。需要在 GitHub 上先建一个空仓库：

访问 https://github.com/new

| 字段 | 值 |
| --- | --- |
| Repository name | `musickit` |
| Owner | `musdrop` |
| Visibility | Public（开源项目） |
| Initialize with README | **不要勾**（本地已有） |
| .gitignore / license | **都不要选**（本地已有） |

### 1.2 推送

```bash
cd D:\Program\musickit
git remote add origin https://github.com/musdrop/musickit.git
git branch -M main
git push -u origin main
```

如果之前配过别的 remote：

```bash
git remote set-url origin https://github.com/musdrop/musickit.git
git push -u origin main
```

### 1.3 验证

```bash
git remote -v          # 应显示 musdrop/musickit
```

推送成功后，`.github/workflows/ci.yml` 会自动跑第一次 CI。
到 https://github.com/musdrop/musickit/actions 看结果。

### 1.4 代码里已就位的位置

仓库地址出现在这些地方，已经全部改为 `musdrop/musickit`：

| 文件 | 字段 |
| --- | --- |
| `package.json` | `repository.url` |
| `packages/*/package.json`（8 个） | `repository.url` 与 `repository.directory` |
| `README.md` | 徽章链接、clone 命令 |
| `CHANGELOG.md` | 版本对比链接 |
| `templates/*/README.md` | 指回框架仓库的链接 |
| `examples/*/README.md` | 同上 |

---

## 二、npm 包名

### 2.1 当前状态：暂不发布

包还没有发到 npm。用户通过以下方式使用：

- `git clone` + `pnpm install`（框架开发者）
- `create-musickit --tarball`（用本地打包产物生成项目，全链路可用）

### 2.2 未发布时脚手架的限制

`create-musickit` 生成的项目，`package.json` 里写的是：

```json
{ "@musickit/core": "0.1.0", "@musickit/strudel": "0.1.0", "@musickit/cli": "0.1.0" }
```

这些版本号**只在包真的发布到 npm 之后才能解析**。
在发布之前，用脚手架生成的项目执行 `npm install` 会失败。

**未发布期间的替代方案**：用 `--tarball` 模式，从本地打包产物安装：

```bash
node scripts/pack.mjs --clean
node packages/create-musickit/bin/create-musickit.js /tmp/my-music --tarball .release
```

这样不依赖 npm，全链路仍然通。详见 [local-development.md](local-development.md)。

### 2.3 将来要发布时

**已实测：`@musickit` 这个 scope 目前没有被占用**——查询 `@musickit/core`
返回 404，说明 registry 上没有该 scope 下的包。

但这不等于你能用：npm 的 scope 必须对应一个**已注册的组织或用户名**。

步骤：

1. 注册 npm 账号。查询 `musdrop` 也返回 404，说明该用户名尚未注册：
   https://www.npmjs.com/signup

2. 二选一：

   **方案 A：用 `@musickit` scope（推荐，包名更中性）**

   在 npm 创建组织 `musickit`：
   https://www.npmjs.com/org/create
   - 免费计划即可发布 public 包
   - 组织名就是 scope

   **方案 B：用 `@musdrop` scope（无需创建组织）**

   npm 用户名的 scope 自动拥有，注册完账号即可使用。
   但需要改 240 处 `@musickit/` 引用 + 8 个包名 + 全部文档。

   **建议先按方案 A 试**：`musickit` 组织名如果没被别人占用，
   改造成本为零；万一注册不到再考虑方案 B。

3. 生成 automation token：
   npm → Access Tokens → Generate New Token → Automation
   存进 GitHub 仓库密钥 `NPM_TOKEN`

4. 发布：`node scripts/publish.mjs`（详见 [releasing.md](releasing.md)）

### 2.4 代码里已就位的位置

所有 8 个包都有：

```json
"publishConfig": { "access": "public" }
```

**这一条不能少**：scoped 包（`@xxx/yyy`）默认被 npm 当作私有包，
没有它 `pnpm publish` 会失败或要求付费账号。

> 注：这一项之前漏了 5 个包（strudel / audio / analyzer / renderer / cli），
> 已补全。

---

## 三、其他需要人工确认的

### 3.1 许可证署名

已写入 `LICENSE` 末尾、8 个 `package.json` 的 `author`、`README.md`：

```
Copyright (C) 2026 hujinhui
```

如果「hujinhui」不是你想对外显示的名字（比如想用 `musdrop`），
告诉我，一次改掉。

### 3.2 仓库描述与话题

创建仓库后建议填：

- Description: `用代码写音乐。面向 Coding Agent 的音乐创作框架。`
- Topics: `music`, `typescript`, `strudel`, `coding-agents`, `daw`,
  `audio`, `web-audio`, `music-composition`

### 3.3 分支保护（可选）

推送后可以在 Settings → Branches 加一条规则保护 `main`，
要求 CI 通过才能合并。

---

## 四、检查清单

推送前：

```
[ ] git remote 指向 musdrop/musickit
[ ] pnpm verify 通过
[ ] 所有包的 publishConfig 为 public
[ ] README 徽章链接可访问（推送后才会亮）
```

推送后：

```
[ ] GitHub Actions 的 CI 全绿
[ ] 仓库主页能正常显示 README
[ ] 打第一个 tag：git tag v0.1.0 && git push --tags
[ ] 创建 Release（可基于 CHANGELOG）
```
