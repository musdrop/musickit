# 发布

MusicKit 包含 8 个互相依赖的包，共用同一版本号。部分发布或版本不匹配
比不发布造成的问题更严重，因此流程由脚本强制执行。

## 一次性配置

1. 在 npm 创建 `musickit` 组织，或修改全部 `packages/*/package.json` 中的 scope。
2. 创建 npm automation token，添加为仓库密钥 `NPM_TOKEN`。

## 发布步骤

```bash
# 0. 工作树必须干净且与 main 同步
git status --porcelain          # 输出为空
git pull

# 1. 全量验证
pnpm verify

# 2. 全部包升版
node scripts/version.mjs 0.2.0  # 或 patch | minor | major

# 3. 验证 tarball 可安装
node scripts/release-check.mjs

# 4. 演练
node scripts/publish.mjs --dry-run

# 5. 正式发布
node scripts/publish.mjs --otp <验证码>

# 6. 打标签
git tag v0.2.0 && git push --tags
```

也可通过 GitHub Actions 的 **Release** workflow 执行步骤 1–5。
该 workflow 设置 `NPM_CONFIG_PROVENANCE=true` 并创建标签；
需要同时取消 dry run 并在确认字段输入 `publish` 才会真正上传。

## 约束与原因

### 必须使用 `pnpm publish`

只有 pnpm 会将 `workspace:*` 依赖重写为具体版本号。`npm publish`
产出的 tarball 保留 `workspace:*`，从 registry 安装时解析失败。

`scripts/release-check.mjs` 对这一点有强制检查。

### 发布顺序

```
core → strudel → audio → analyzer → renderer → studio → cli → create-musickit
```

用户安装 `@musickit/cli` 时，其余包按版本范围解析，依赖必须已存在于 registry。
顺序定义在 `scripts/package-order.mjs`，所有构建与发布脚本共用该来源。

### 上传前验证

`release-check.mjs` 执行以下检查：

1. 打包全部包
2. 将 tarball 安装到工作区之外的临时项目
3. 逐个 `import`
4. 运行 `musickit` 可执行文件

可发现的发布缺陷：

| 缺陷 | 检测方式 |
| --- | --- |
| `main`/`exports` 指向被 `files` 排除的文件 | 检查 tarball 内是否包含声明的入口 |
| 发布 TypeScript 源码而非编译产物 | 入口以 `.ts`/`.tsx` 结尾 |
| 残留 `workspace:*` | 检查 tarball 内的 manifest |
| 依赖无法安装 | 在干净目录执行 `npm install` |

### 禁止从脏工作树发布

除设置 `MUSICKIT_ALLOW_DIRTY=1` 外，脚本拒绝执行。
tarball 必须对应一个提交。

## 发布后验证

在仓库以外的目录执行：

```bash
mkdir /tmp/mk-check && cd /tmp/mk-check
npm init -y
npm i @musickit/cli
npx musickit doctor
```

通过后基于标签创建 GitHub Release。

## 异常处理

npm 不允许重复发布同一版本。发布出现问题时的处理顺序：

1. **优先废弃而非撤回。** `npm deprecate` 保留可安装性；
   撤回会破坏已有依赖。
2. 发布修复版本：`node scripts/version.mjs patch`。
3. 若仅部分包发布成功，它们处于与其他包不一致的版本。
   应发布补丁版本向前修复，不要尝试补发不一致的集合。
   `publish.mjs` 拒绝版本不一致的发布，正是为了防止该情况静默发生。

## 版本策略

所有包共用同一版本号，内部依赖锁定到精确版本而非范围。
用户安装 `@musickit/cli@0.2.0` 时，获得的 `@musickit/core` 即 `0.2.0`，
与测试环境一致。

`1.0.0` 之前的 minor 版本可能包含破坏性变更，patch 版本不应包含。
