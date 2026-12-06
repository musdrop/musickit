# CLI 参考

每个命令都支持 `--json`。JSON 模式下 stdout **只**输出结构化 JSON，日志走
stderr。失败返回非零退出码和稳定的 `error.type`。

```
{ "success": true,  "data": { ... }, "warnings": [...] }
{ "success": false, "error": { "type": "...", "message": "...", "hint": "..." } }
```

## 错误类型

| 类型 | 含义 |
| --- | --- |
| `PROJECT_NOT_FOUND` | 当前目录及上级都找不到 MusicKit 项目 |
| `PROJECT_LOAD_FAILED` | 入口模块 import 时抛异常 |
| `VALIDATION_FAILED` | 作品/pattern 校验失败 |
| `COMPOSITION_NOT_FOUND` | 作品 id 不存在 |
| `TRACK_NOT_FOUND` | 轨道 id 不存在 |
| `RENDER_FAILED` | 渲染产出不可用 |
| `USAGE_ERROR` | 参数错误 |
| `INTERNAL_ERROR` | 未预期的失败 |

## `musickit check`

```bash
musickit check --json
```

```json
{ "success": true, "compositions": 1, "tracks": 8, "events": 423,
  "errors": [], "warnings": [] }
```

有任何 error 时退出码为 1。它会一次性报告**全部**问题，不是只报第一个。

## `musickit list`

```bash
musickit list --json
```

列出 id、标题、bpm、小节数、轨道数、段落数与随机种子。

## `musickit inspect <composition>`

```bash
musickit inspect midnight-drive/main --json
```

```json
{ "id": "main", "bpm": 96, "bars": 16, "durationSeconds": 40,
  "revision": "befcc7725a151646", "totalEvents": 423,
  "sections": [{ "id": "intro", "startBar": 0, "bars": 4, "endBar": 4 }],
  "tracks": [{ "id": "kick", "eventCount": 64, "pitchRange": [36, 36],
               "firstEventBar": 4, "lastEventBar": 15 }] }
```

发现「某条轨静默」最快的手段：看 `eventCount: 0`。

## `musickit inspect --symbolic`

```bash
musickit inspect my-song/main --symbolic --json
```

在 `inspect` 之上附加符号分析。**不需要渲染音频**，成本很低，适合频繁调用。

```json
{ "data": {
  "totalEvents": 387,
  "symbolic": {
    "eventsPerBar": 24.19,
    "silentBars": [],
    "densityByBar": [24, 24, 24],
    "pitchHistogram": { "36": 64, "43": 32 }
  }
} }
```

`silentBars` 是最有用的字段：完全没有任何事件的小节列表。如果不是有意留白，
通常意味着 `arrange` 小节数不足或 `.mask()` 写错。

## `musickit events <composition>`

```bash
musickit events midnight-drive/main --track piano --from-bar 8 --to-bar 12 --json
```

小节区间是 **0 开始、左闭右开** `[from, to)`。`--limit`（默认 500）限制返回
数量，响应里 `total`、`returned`、`truncated` 三个字段说明是否被截断。

每个事件包含：`bar`、`barDisplay`、`startSeconds`、`durationSeconds`、
`type`、`pitch`、`note`、`sample`、`gain`、`pan`。

## `musickit render <composition>`

```bash
musickit render midnight-drive/main                   # -> out/midnight-drive/main.wav
musickit render midnight-drive/main --stems           # + out/midnight-drive/stems/<轨>.wav
musickit render midnight-drive/main --stem piano --stem bass
musickit render midnight-drive/main --sample-rate 48000 --bit-depth 24 --tail 3
musickit render midnight-drive/main --no-analyze
```

同时写出 `<名称>.analysis.json`。每个分轨在独立进程里渲染——这是硬性要求，
不是优化（superdough 每进程只能绑定一个 AudioContext）。

默认 48 kHz、24-bit、立体声。

## `musickit export <composition>`

```bash
musickit export midnight-drive/main --format midi
```

写出 `out/<work>/<id>.mid`：format 1、960 PPQ、每条轨一个 MIDI 轨，另加一条
conductor 轨。只导出有音高的事件；纯采样触发与全部效果器都不包含在内，
命令会报告跳过了多少个。

## `musickit analyze <file.wav>`

```bash
musickit analyze out/midnight-drive/main.wav --json
```

报告 `peakDbfs`、`rmsDbfs`、`integratedLufs`（**近似值**——未加权 RMS，
不是 BS.1770 认证测量）、`clippingSamples`、`silenceRatio`、`dcOffset`、
`stereoBalanceDb`，以及可读的 `warnings`。

## `musickit instruments`

```bash
musickit instruments --json
```

列出可用的合成器音色与噪声发生器。**改代码前先查，不要猜音色名。**

```json
{ "success": true, "data": { "instruments": [
  { "id": "triangle", "kind": "synth", "pitched": true,
    "description": "三角波，比正弦略亮。适合贝斯、柔和旋律",
    "tags": ["基础", "柔和", "贝斯"] }
] } }
```

`pitched: false` 表示噪声类（`white` / `pink` / `brown`），不需要 `note()`。

## `musickit samples`

```bash
musickit samples --json
```

列出 `shared/samples/` 与 `works/<work>/assets/samples/` 下的本地音频文件。**返回空数组是正常的**——
项目不捆绑采样，示例里的鼓由合成器生成。

```json
{ "success": true, "data": { "count": 0, "samples": [] } }
```

## `musickit studio`

```bash
musickit studio                  # 启动并打开浏览器（默认 3000 端口）
musickit studio -p 4000          # 指定端口
musickit studio --no-open        # 不自动打开
```

启动本地 Web 界面，查看多轨时间轴、钢琴卷帘并试听。
**不是编辑器**——修改仍然通过编辑代码完成。

`--json` 模式下不阻塞，只返回将要监听的端口信息后立即退出。

## `musickit doctor`

检查 Node 版本、Web Audio 实现、superdough 与项目发现。

## JSON 解析注意事项

Strudel 在 import 时会用 `console.log` 打一行装饰性 banner。
CLI 在 `--json` 模式下会把杂散的 stdout 写入重定向到 stderr，所以

```bash
musickit check --json | jq .success
```

是安全的。如果你直接调用库而不是通过 CLI，也需要在 import Strudel 之前
装同样的守卫（`packages/cli/src/stdout-guard.ts`）。
