# Music Studio

浏览器界面，用来查看音乐结构、试听和检查轨道。**不是编辑器**——所有修改仍然
通过编辑代码完成。

```bash
npx musickit studio              # 启动并打开浏览器
npx musickit studio -p 4000      # 指定端口
npx musickit studio --no-open    # 不自动打开
```

默认地址 http://127.0.0.1:3000

---

## 界面结构

| 区域 | 功能 |
| --- | --- |
| 顶部播放控制 | 播放 / 暂停 / 停止、时间显示、拖动定位、当前版本号 |
| 左侧项目浏览器 | 作品列表、轨道列表、M / S 试听开关 |
| 中央时间轴 | 小节标尺、曲式段落、多轨事件、播放指针、缩放 |
| 底部检查器 | 钢琴卷帘（乐器轨）或事件列表（采样轨） |

界面语言为中文。

---

## 关键设计决策

### 音频在 Node 侧渲染，浏览器只播放

Studio **不在浏览器里重新合成音频**。它向本地服务请求 WAV，服务端用与
`musickit render` 完全相同的渲染器生成，然后浏览器播放这个文件。

原因有两条：

1. **一个进程只能绑定一个 `AudioContext`**（见
   [reproducibility.md](reproducibility.md)）。浏览器里切换作品需要反复重建
   整套效果器状态，很容易出问题。
2. **双引擎必然导致听感和导出不一致**。如果 Studio 用一套合成路径、导出用
   另一套，用户听到的就不是最终产物。

代价是每次切换作品要等一次渲染（示例项目 42 秒的曲子约 3 秒）。同 revision
的第二次请求命中缓存，约 10ms。

### 时间轴画的是真实事件，不是虚构的 Clip

规格 §11.2 明确要求：没有显式定义 Clip 的作品，不应人为推断出工程 Clip 边界。
所以时间轴上的每个色块都是一个**实际的音乐事件**，长度等于它的真实时值。

### 播放指针来自音频时钟

`Transport` 从 `<audio>` 元素的 `currentTime` 读取位置，`requestAnimationFrame`
只负责把值搬到界面。绝不用 `setInterval` 累加时间——长时间播放会漂移，
造成视听不同步。

### M / S 只影响试听

静音和独奏按钮不修改源码。要永久调整音量，改代码里的 `gainDb`。
（这和常见 DAW 一致，也是规格 §11.5 的要求。）

---

## 热更新

修改 `src/` 下的任意文件，界面会自动更新：

```
改文件 → 防抖 300ms → 子进程重新加载并编译 → SSE 推送 → 前端拉新数据
```

### 为什么编译要开子进程（重要）

这是本项目最隐蔽的一个坑。

直觉做法是给 `import()` 的 URL 加时间戳绕开 ESM 缓存：

```ts
await import(`${entryUrl}?t=${Date.now()}`);   // 看起来能行
```

**它不行。** 因为入口 `src/index.ts` 里写的是：

```ts
import song from './compositions/song.ts';
```

给入口 URL 加时间戳只让**入口**重新执行，`./compositions/song.ts` 的 URL 没变，
仍命中 ESM 缓存。实测结果是：改了作品文件，界面显示的还是旧数据；写坏了也不
报错，因为根本没用新代码。

唯一可靠的做法是让加载发生在一个全新的模块图里，也就是子进程：

```ts
execFile(process.execPath, ['--input-type=module', '--eval', script], { cwd: rootDir })
```

代价是每次重新编译约 100ms 的进程启动开销。热更新本来只在文件变化时触发，
可以接受。

对应实现见 `packages/cli/src/project.ts` 的 `loadCompiledInChild()`。

### 错误恢复

编译失败时：

- 界面**继续显示上一次有效版本**，不闪白、不清空
- 顶部出现诊断面板，显示错误原文
- 修好代码后自动恢复，revision 递增

实测流程（改了 `bars: 16` → `20` 再写坏再修复）：

```
① 正常       rev=1  bars=16  387 事件  无错误
② 改 bars=20 rev=2  bars=20  481 事件  无错误
③ 写坏代码   rev=2  bars=20           error: Expression expected   ← 数据保留
④ 修复       rev=3  bars=16  387 事件  无错误
```

---

## 已知限制

- **切换作品需要重新渲染**，约 2–5 秒。多作品项目的首次切换会明显变慢。
  按 revision 缓存后，同一作品的二次切换是瞬时的。
- **音频缓存目录** `.musickit/cache/` 会随改动累积。可以随时删除，属于派生
  产物。
- **还没有波形显示**：`server/project.ts` 里的 `waveformFor()` 已经实现，
  但界面还没接。这是下一步。
- **没有拖拽编辑**，按设计如此（规格 §1.3 明确不做 GUI 编曲）。
- 前端测试目前只覆盖纯逻辑（试听状态）。DOM 交互测试需要 jsdom 或
  Playwright，尚未接入。

---

## 实现结构

```
packages/studio/
├── server/
│   ├── index.ts          服务端入口
│   ├── studio-server.ts  HTTP + SSE + 文件监听
│   └── project.ts        项目 → 前端数据结构
├── src/
│   ├── App.tsx           主界面布局
│   ├── store.ts          Zustand 状态
│   ├── transport.ts      播放控制（音频时钟驱动）
│   ├── components/
│   │   ├── TransportBar.tsx
│   │   ├── ProjectExplorer.tsx
│   │   ├── Timeline.tsx      Canvas 2D 绘制
│   │   ├── Inspector.tsx     钢琴卷帘 / 事件列表
│   │   └── DiagnosticsPanel.tsx
│   └── styles.css
└── index.html
```

前端由 Vite 构建到 `dist/client`，服务端由 tsc 编译到 `dist/server`。
两者共用 `dist/` 下的不同子目录，因此 vite 配置里 `emptyOutDir` 只清空自己的
输出目录，不能清空整个 `dist`。
