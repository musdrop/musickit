# AGENTS.md

你在一个 **MusicKit** 音乐项目中工作。音乐是 TypeScript 代码，不是图形界面。

通用方法（怎么写、怎么验证、有哪些坑）见 MusicKit Skill。
**本文件只讲这个项目的具体情况。**

## 三条铁律

1. **音乐源码是唯一事实来源。** 不编辑 `out/`、`.musickit/cache/`、`node_modules/`。
2. **一个 Strudel cycle = 一个小节。** 代码和 CLI 里从 0 开始，Studio 显示从 1 开始。
   区间左闭右开 `[from, to)`。
3. **没有验证就不算完成。**

## 本项目的验证命令

```bash
npm run check      # 校验项目
npm run inspect    # 看每条轨的事件数
npm run render     # 渲染 WAV（含分轨）
npm run analyze    # 分析渲染结果（需先 render）
npm run verify     # check + render + analyze 一条龙
npm run studio     # 打开 Web 界面
```

改完代码**至少**跑 `npm run verify`。

## 项目结构

```
src/index.ts              项目入口，注册所有作品
src/compositions/*.ts     作品定义（主要改这里）
public/samples/           本地音频素材（可选）
out/                      渲染产物（自动生成，不要手工编辑）
```

新增作品：在 `src/compositions/` 建文件，然后在 `src/index.ts` 里
加进 `defineProject({ compositions: [...] })`。

## 本项目没有本地采样

`npx musickit samples` 会返回空——这是正常的。所有音色都来自合成器。

要加真实采样：把 wav 放进 `public/samples/`，然后用采样注册接口接入。
**不要臆造采样名**，不存在的名字不会报错，只会没声音。

## 修改时注意

- 只改需要的轨道和段落，不要重新生成整首
- `id`、`bpm`、`bars` 保持稳定——输出文件名和引用都依赖它们
- 改完对比事件数，确认没有意外变化
- 加了和弦之后要重新测电平（三音和弦比单音高约 9.5 dB）

## 提交前

```
[ ] npm run verify 通过
[ ] 没有提交 out/ 或 .musickit/
[ ] CHANGELOG 或作品说明已更新（如果改动明显）
```
