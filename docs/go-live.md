# 上线检查清单

发布前必须在外部平台完成的事项。这些步骤无法在代码中自动化。

## 前置条件

| 项目 | 值 |
| --- | --- |
| GitHub 账号 | `musdrop` |
| npm 账号 | `musdrop`（尚未注册） |
| 仓库地址 | `https://github.com/musdrop/musickit` |
| npm scope | `@musickit`（registry 上无占用，需对应已注册组织） |

## 一、GitHub 仓库

### 创建

在 https://github.com/new 创建仓库，配置如下：

| 字段 | 值 |
| --- | --- |
| Repository name | `musickit` |
| Owner | `musdrop` |
| Visibility | Public |
| Initialize with README | 否 |
| Add .gitignore | 否 |
| Choose a license | 否 |

后三项必须留空。仓库已包含这些文件，初始化会产生冲突。

### 推送

```bash
git remote add origin https://github.com/musdrop/musickit.git
git branch -M main
git push -u origin main
```

### 验证

```bash
git remote -v                    # 应指向 musdrop/musickit
git ls-remote --heads origin     # 应返回 refs/heads/main
```

推送后 `.github/workflows/ci.yml` 自动触发首次构建，
结果见 https://github.com/musdrop/musickit/actions。

### 仓库元数据

在 Settings 中补充：

```
Description: 用代码写音乐。面向 Coding Agent 的音乐创作框架 —— TypeScript + Strudel，渲染 WAV/MIDI
Topics:      music, typescript, strudel, coding-agents, music-composition,
             web-audio, daw, wav, midi
```

### 涉及的代码位置

仓库地址在以下文件中出现，修改账号时需要同步更新：

| 文件 | 字段 |
| --- | --- |
| `package.json` | `repository.url` |
| `packages/*/package.json` | `repository.url`、`repository.directory` |
| `README.md` | 徽章链接、clone 命令 |
| `CHANGELOG.md` | 版本对比链接 |
| `templates/*/README.md` | 框架仓库链接 |
| `examples/*/README.md` | 框架仓库链接 |

## 二、npm 发布

### 当前状态

包尚未发布到 npm。使用方式：

- 框架开发：`git clone` 后 `pnpm install`
- 生成项目：`create-musickit --tarball`，从本地打包产物安装

### 未发布时的已知限制

`create-musickit` 生成的 `package.json` 声明：

```json
{
  "@musickit/core": "0.1.0",
  "@musickit/strudel": "0.1.0",
  "@musickit/cli": "0.1.0"
}
```

这些版本号需要 registry 上存在对应版本才能解析。发布前，
直接用脚手架生成的项目执行 `npm install` 会失败。

替代方案是 tarball 模式，不依赖 registry：

```bash
node scripts/pack.mjs --clean
node packages/create-musickit/bin/create-musickit.js <目录> --tarball .release
```

详见 [local-development.md](local-development.md)。

### 发布步骤

1. 注册 npm 账号：https://www.npmjs.com/signup
   用户名 `musdrop` 在 registry 上不存在，需先注册。

2. 确定 scope，两种方案：

   **方案 A —— `@musickit`（推荐）**

   查询 `@musickit/core` 返回 404，该 scope 未被占用。
   需创建同名组织：https://www.npmjs.com/org/create
   免费计划可发布 public 包。

   **方案 B —— `@musdrop`**

   用户名本身即 scope，无需创建组织。
   但需同步修改 8 个包名、240 处 `@musickit/` 引用及全部文档。

3. 生成 automation token：
   npm → Access Tokens → Generate New Token → Automation
   保存为 GitHub 仓库密钥 `NPM_TOKEN`。

4. 执行发布：

   ```bash
   node scripts/publish.mjs
   ```

   完整流程见 [releasing.md](releasing.md)。

### 涉及的代码位置

所有包必须声明 `publishConfig.access`：

```json
{
  "publishConfig": { "access": "public" }
}
```

scoped 包默认被视为私有，缺少该字段会导致 `pnpm publish` 失败。

## 三、其他需要确认的事项

### 版权署名

`LICENSE` 末尾、`package.json` 的 `author` 字段、`README.md` 中
均使用 `hujinhui`。如需改为其他名称，需同步修改这三处。

### 分支保护（可选）

Settings → Branches → Add branch protection rule：

- Branch name pattern: `main`
- Require status checks to pass before merging
- 选择 `Verify` 开头的检查项

## 四、检查清单

推送前：

- [ ] `git remote -v` 指向正确仓库
- [ ] `pnpm verify` 通过
- [ ] 全部包声明 `publishConfig.access: "public"`

推送后：

- [ ] GitHub Actions CI 通过
- [ ] 仓库主页正常渲染 README
- [ ] 创建版本标签：`git tag v0.1.0 && git push --tags`
- [ ] 基于 CHANGELOG 创建 GitHub Release
