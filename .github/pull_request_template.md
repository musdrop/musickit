## 这个 PR 做了什么

<!-- 一两句话说明。关联 issue 用 "Fixes #123"。 -->

## 变更类型

- [ ] 缺陷修复
- [ ] 新功能
- [ ] 破坏性变更
- [ ] 文档
- [ ] 重构 / 内部改进

## 验证方式

<!-- 必须填写。运行了什么命令，结果如何。 -->

```bash
npm run verify
```

```
（粘贴输出）
```

如果涉及音频或渲染，另外说明：

```bash
npm run render -- midnight-drive/main --stems
npm run analyze -- out/midnight-drive/main.wav
```

## 检查清单

- [ ] 已运行 `npm run verify` 且通过
- [ ] 新增行为有对应测试
- [ ] 如果是行为上的「坑」，已同时更新 `packages/AGENTS.md` 和测试
- [ ] 没有提交 `out/`、`.musickit/` 等产物
- [ ] 如果是 API 变更，已更新 `CHANGELOG.md`
- [ ] 如果改动了依赖结构，已核对许可证影响
- [ ] 没有引入不必要的音乐表达限制

## 备注

<!-- 任何需要 reviewer 知道的内容：取舍、遗留问题、后续计划。 -->
