# 验证流程

MusicKit 的失败模式大多**不报错**：静默的轨、错的电平、空的小节——代码能编译，
命令能退出，结果不是你想要的。所以流程是唯一的真相来源。

## 作品标识

每个作品是 `works/` 下的一个目录，目录名即 Work ID，完整标识是
`<work-id>/<composition-id>`：

```
works/midnight-drive/index.ts    →  midnight-drive/main
works/procedural-sfx/index.ts    →  procedural-sfx/main
                                    procedural-sfx/ui-clicks
```

只写 `<composition-id>` 也能解析，前提是它在整个仓库里唯一。

## 核心循环

```bash
npm run check                                   # 1. 能解析、能校验吗
npm run --silent inspect -- <work>/<id>                  # 2. 每条轨的事件数对得上吗
npm run render -- <work>/<id> --stems           # 3. 能出音频吗
npm run --silent analyze -- out/<work>/<id>.wav          # 4. 削波了吗？是静音吗？
```

失败模式与排查见 [pitfalls.md](pitfalls.md)。

## 新建作品

只建目录，不改任何全局注册表——Studio 和 CLI 自动发现：

```ts
// works/my-song/index.ts
import { defineProject } from '@musickit/core';
import main from './compositions/main.ts';

export default defineProject({ compositions: [main] });
```

内部结构由你决定：简单作品一个 `index.ts` 就够，复杂作品可以拆
`compositions/` `tracks/` `sections/` `patterns/` `instruments/` `effects/`
`algorithms/` `assets/`。框架只要求入口能导出作品。

节奏上：

1. **先定曲式**——`bpm`、`bars`、段落划分先定，再写 pattern。写完了才发现时长
   不够，要改一堆东西。
2. **一次写一条轨**，每条职责单一。
3. **每加一条轨就跑一次 `check` + `inspect`**，别攒到最后。
4. **渲染分轨，逐条测电平**（见 [mixing.md](mixing.md)）。

## 修改已有作品

- **只改涉及的轨道和段落**，不要重新生成整首。
- `id`、`bpm`、`bars` 和无关轨道保持不动，除非明确要求。
- 改完对比事件数：

```bash
npm run --silent inspect -- <work>/<id> --json     # 改前记下各轨 eventCount
# ...修改...
npm run --silent inspect -- <work>/<id> --json     # 改后对比
```

事件数意外变化的轨道，多半是改错了地方。

## 什么算做完了

```
[ ] check 通过，无 error
[ ] inspect 里每条轨 eventCount 符合预期（不是 0）
[ ] render 成功产出 WAV
[ ] analyze 无削波、非静音、电平合理
```

四条都满足才能说完成。只有「代码能跑」不算。
