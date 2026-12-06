# 验证流程

MusicKit 的失败模式大多**不报错**。静默的轨、错的电平、空的小节——代码能编译，
命令能退出，但结果不是你想要的。

所以流程不是形式，是唯一的真相来源。

## 作品标识

每个作品是 `works/` 下的一个目录，目录名就是 Work ID，完整标识是
`<work-id>/<composition-id>`：

```
works/midnight-drive/index.ts        →  midnight-drive/main
works/procedural-sfx/index.ts        →  procedural-sfx/main
                                        procedural-sfx/ui-clicks
```

只写 `<composition-id>` 也能解析，前提是它在整个仓库里唯一。写全更有把握。

## 核心循环

```bash
npm run check                                    # 1. 能解析、能校验吗
npm run inspect -- <work>/<id>                   # 2. 每条轨的事件数对得上吗
npm run events -- <work>/<id> --track <t> --from-bar N --to-bar M
npm run render -- <work>/<id> --stems            # 3. 能出音频吗
npm run analyze -- out/<work>/<id>.wav           # 4. 削波了吗？是静音吗？
npm run export -- <work>/<id>                    # 5. 需要 MIDI 时
```

| 步骤 | 抓什么 |
| --- | --- |
| `check` | 加载失败的作品、语法错、结构错、段落越界、轨道 id 重复 |
| `inspect` | **某条轨 0 事件**（最常见的静默失败） |
| `events` | 音符和时值是不是你想要的 |
| `render` | 渲染是否抛错 |
| `analyze` | 削波、静音、电平过低 |

## 新建一个作品

1. **只建目录，不改全局注册表。** 新增 `works/<name>/index.ts` 就完成注册；
   Studio 和 CLI 都自动发现它。不需要修改任何其他文件。

   ```ts
   // works/my-song/index.ts
   import { defineProject } from '@musickit/core';
   import main from './compositions/main.ts';

   export default defineProject({ compositions: [main] });
   ```

2. **先定曲式** —— 决定 bpm、bars、段落划分，再写 pattern。
   写完了才发现时长不够，要改一堆东西。
3. **一次写一条轨。** 每条轨职责单一（底鼓就是底鼓）。
4. **每加一条轨就跑一次 `check` + `inspect`**，别攒到最后。
5. **渲染分轨，逐条测电平。**

作品内部的目录结构由你决定：简单作品一个 `index.ts` 就够，复杂作品可以拆
`compositions/`、`tracks/`、`sections/`、`patterns/`、`instruments/`、`effects/`、
`algorithms/`、`assets/`。框架只要求入口能导出作品。

## 修改已有作品

当请求是「改一下副歌」或「贝斯太响了」：

- **只改涉及的轨道和段落。** 不要重新生成整首。
- `id`、`bpm`、`bars` 和无关轨道保持不动，除非明确要求。
- 改完对比事件数：

```bash
npm run inspect -- <work>/<id> --json     # 改前记下各轨 eventCount
# ...修改...
npm run inspect -- <work>/<id> --json     # 改后对比
```

事件数意外变化的轨道，多半是改错了地方。

## 排查：某条轨没有声音

按这个顺序查，命中率从高到低：

```bash
# 1. 事件数是不是 0
npm run inspect -- <work>/<id>

# 2. 某些小节是不是空的
npm run inspect -- <work>/<id> -- --symbolic     # 看 silentBars

# 3. 音色名是不是写错了
npm run instruments

# 4. 具体音符对不对
npm run events -- <work>/<id> --track <t> --from-bar 0 --to-bar 4
```

第 1 步是 0，通常是：
- `withSeed(42, pat)` 传了数字（应该传数字给我们封装的版本，它接受数字；
  裸 Strudel 版本只接受函数）
- `arrange` 里有一段是 `s('~')`（会让整个 pattern 静音）
- `arrange` 各段小节数加起来小于 `bars`

## 排查：混音不对

```bash
npm run render -- <work>/<id> --stems
npm run analyze -- out/<work>/<id>.wav --json
npm run analyze -- out/<work>/stems/<最响的轨>.wav --json
```

`analyze` 的 `clippingSamples` 大于 0 就说明削波。
**降最响那条轨的 `gainDb`，不要所有轨一起降**——那只会整体变小，相对关系
还是错的。

目标：混音峰值留 2–3 dB 余量（即 −2 到 −3 dBFS）。详见 [mixing.md](mixing.md)。

## 什么算「做完了」

```
[ ] check 通过，无 error
[ ] inspect 里每条轨的 eventCount 符合预期（不是 0）
[ ] render 成功产出 WAV
[ ] analyze 无削波、非静音、电平合理
```

四条都满足才能说完成。只有「代码能跑」不算。
