# 发布

MusicKit 发布 8 个互相依赖的包，版本统一。部分发布或格式错误的发布
比不发布更糟，所以流程是脚本化并经过验证的，不靠记忆。

## 一次性配置

1. 在 npm 上创建 `musickit` 组织（或修改所有 `packages/*/package.json` 的 scope）。
2. 创建 npm automation token，添加为仓库密钥 `NPM_TOKEN`。

## 发布清单

```bash
# 0. 干净的工作树，且与 main 同步
git status --porcelain      # 必须为空
git pull

# 1. 全量验证
pnpm verify

# 2. 所有包一起升版（共用一个版本号）
node scripts/version.mjs 0.2.0      # 或 patch | minor | major

# 3. 证明 tarball 装得上
node scripts/release-check.mjs

# 4. 演练发布
node scripts/publish.mjs --dry-run

# 5. 正式发布
node scripts/publish.mjs --otp 123456

# 6. 打标签
git tag v0.2.0 && git push --tags
```

或在 GitHub Actions 里跑 **Release** workflow，它会以
`NPM_CONFIG_PROVENANCE=true` 执行 1–5 并创建标签。除非同时取消 dry run
并在确认框里输入 `publish`，否则它会拒绝真正上传。

## 为什么用脚本，而不是显而易见的命令

**必须用 `pnpm publish`，不能用 `npm publish`。** 只有 pnpm 会把
`workspace:*` 依赖重写成具体版本号。npm 打出的 tarball 保留 `workspace:*`，
从 registry 装会失败。这一点是 `release-check.mjs` 在开发中发现的，
不是推理出来的。

**按依赖顺序发布。** `core → strudel → audio → analyzer → renderer → studio →
cli → create-musickit`。用户安装 `@musickit/cli` 时，其余包按版本范围解析，
所以依赖必须先存在。

**上传前验证，不是上传后。** `release-check.mjs` 会打包每个包，把 tarball 装进
一个工作区之外的临时项目，逐个 import，再运行 `musickit` 可执行文件。
它能抓出：

- `main`/`exports` 指向被 `files` 排除的文件
- 误发布 TypeScript 源码而不是编译产物
- 残留的 `workspace:*`
- tarball 里缺少声明的入口文件

**绝不在脏工作树上发布。** 除非设置了 `MUSICKIT_ALLOW_DIRTY=1`，脚本会拒绝。
tarball 必须对应一个提交。

## 发布之后

```bash
# 在与仓库无关的目录里
mkdir /tmp/mk-check && cd /tmp/mk-check
npm init -y
npm i @musickit/cli
npx musickit doctor
```

然后从标签创建 GitHub Release。

## 出问题时

npm 不允许重发同一版本。发布坏了时：

1. 决定是**废弃**（`npm deprecate`）还是**撤回**。优先选废弃——
   撤回会破坏已有依赖者。
2. 发布修复补丁：`node scripts/version.mjs patch`。
3. 如果只有部分包发出去了，它们就处在一个其他包没有的版本上。
   用补丁版本向前修复，不要试图发布一个不匹配的集合——
   `publish.mjs` 拒绝版本不一致，正是为了防止这一点静默发生。

## 版本策略

所有包共用一个版本号，内部依赖锁定到精确版本而不是范围。这用一点冗余换来
可预测性：用户装 `@musickit/cli@0.2.0`，拿到的就是被测过的
`@musickit/core@0.2.0`。

`1.0.0` 之前，minor 版本可能包含破坏性变更；patch 版本不应该。
