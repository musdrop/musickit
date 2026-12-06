# Music Studio

浏览器界面，用来查看音乐结构、试听和检查轨道。**不是编辑器**——所有修改仍然通过
编辑代码完成。

```bash
npm run dev                      # 启动并打开浏览器
npm run dev -- -p 4000           # 指定端口
npm run dev -- --no-open         # 不自动打开
```

默认地址 http://127.0.0.1:3000

## 界面

| 区域 | 功能 |
| --- | --- |
| 顶部播放控制 | 播放 / 暂停 / 停止、时间显示、拖动定位、当前版本号 |
| 左侧项目浏览器 | 按作品目录分组的作品列表、轨道列表、M / S 试听开关 |
| 中央时间轴 | 小节标尺、曲式段落、多轨事件、播放指针、缩放 |
| 底部检查器 | 钢琴卷帘（乐器轨）或事件列表（采样轨） |

界面语言为中文。

## 设计约束

### 音频在 Node 侧渲染，浏览器只播放

Studio 不在浏览器里合成音频。它向本地服务请求 WAV，服务端用与 `npm run render`
相同的渲染器生成，浏览器只播放该文件。

1. **一个进程只能绑定一个 `AudioContext`**，浏览器内切换作品需反复重建效果器状态。
2. 双引擎会导致试听与导出不一致：用户听到的不是最终产物。

代价是切换作品需等待渲染（42 秒的曲子约 3 秒）。同 revision 的二次请求命中缓存，
约 10ms。

### 时间轴画的是真实事件

不推断 Clip 边界。时间轴上每个色块是一个实际音乐事件，长度等于其真实时值。

### 播放指针来自音频时钟

`Transport` 从 `<audio>` 的 `currentTime` 读位置，`requestAnimationFrame` 只负责
搬运。不用 `setInterval` 累加——长时间播放会漂移。

### M / S 只影响试听

静音与独奏不修改源码。永久调整音量需改代码里的 `gainDb`。

## 热更新

修改 `works/` 下任意作品的文件，界面会自动更新：

```
改文件 → 防抖 300ms → 子进程重新加载并编译 → SSE 推送 → 前端拉新数据
```

### 为什么编译要开子进程

给 `import()` 的 URL 加时间戳无法绕开 ESM 缓存：

```ts
await import(`${entryUrl}?t=${Date.now()}`);   // 无效
```

入口 `works/<work>/index.ts` 内部 `import main from './compositions/main.ts'`，子模块
URL 未变，仍命中缓存。结果是改了作品文件界面显示旧数据、写坏了也不报错。

可靠做法是让加载发生在全新的模块图里，即子进程，代价是每次重新编译约 100ms 的进程
启动开销。实现见 `packages/cli/src/project.ts` 的 `loadWorkSnapshotInChild()`。

### 错误恢复

编译失败时界面继续显示上一次有效版本（未改动的作品照常可用），顶部显示含错误原文的
诊断面板，修好后自动恢复、revision 递增。

```
① 正常       rev=1  bars=16  387 事件  无错误
② 改 bars=20 rev=2  bars=20  481 事件  无错误
③ 写坏代码   rev=2  bars=20           error: Expression expected   ← 数据保留
④ 修复       rev=3  bars=16  387 事件  无错误
```

## 能力边界

| 不支持 | 说明 |
| --- | --- |
| 拖拽编辑 | 所有修改通过编辑代码完成 |
| 即时切换作品 | 需重新渲染，约 2–5 秒；同 revision 二次切换瞬时 |
| 单轨波形 | 只显示整段混音的波形，见下文 |

`.musickit/cache/` 随改动累积，属派生产物，可随时删除。

## 实现结构

```
packages/studio/
├── server/
│   ├── index.ts          服务端入口
│   ├── studio-server.ts  HTTP + SSE + 文件监听
│   └── project.ts        作品 → 前端数据结构
├── src/
│   ├── App.tsx           主界面布局
│   ├── store.ts          Zustand 状态
│   ├── transport.ts      播放控制（音频时钟驱动）
│   └── components/       TransportBar / ProjectExplorer / Timeline / Inspector / DiagnosticsPanel
└── index.html
```

服务端是普通 ESM 模块，直接以源码被 CLI 导入，没有编译步骤。前端由 Vite 构建到
`dist/client`（已 gitignore）——浏览器无法执行 `.tsx`，这是仓库里唯一必须有构建
步骤的一环。

`npm run dev` 在产物缺失时会自动构建一次，之后走缓存。需要提前构建或排查前端
问题时用 `npm run build:studio`。

## 波形

时间轴底部叠加整段混音的波形，来自实际渲染出的 WAV，不是装饰性的假数据。

- 波形接口 `/api/waveform/<work>/<id>` 读磁盘上已渲染的 WAV，缩到 800 个峰值点
- 尚未渲染时返回 404，界面不画（渲染完成后自动出现）
- 服务端若不提供 `waveformFor`，路由返回 501，而不是让 Studio 起不来

波形是整首混音而不是单轨：单轨波形需要为每条分轨单独渲染，代价远大于收益。
