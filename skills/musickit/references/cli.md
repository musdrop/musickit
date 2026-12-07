# CLI 参考

每个命令都支持 `--json`。JSON 模式下 stdout **只**输出结构化 JSON，日志走
stderr；失败返回非零退出码和稳定的 `error.type`。

```
{ "success": true,  "data": { ... }, "warnings": [...] }
{ "success": false, "error": { "type": "...", "message": "...", "hint": "..." } }
```

## 通过 npm 调用时必须加 --silent

`npm run` 自己会往 stdout 打两行命令回显，直接破坏 JSON：

```bash
npm run inspect -- midnight-drive/main --json          # ✗ stdout 前两行是 npm 横幅
npm run --silent inspect -- midnight-drive/main --json # ✓ stdout 只有 JSON
```

所有 agent 侧调用都写成 `npm run --silent <cmd> -- <args>`。
直接调 `node packages/cli/bin/musickit.js` 不受影响。

## 错误类型

| 类型 | 含义 |
| --- | --- |
| `PROJECT_NOT_FOUND` | 当前目录及上级都找不到含 `works/` 的仓库 |
| `PROJECT_LOAD_FAILED` | 作品入口 import 时抛异常 |
| `VALIDATION_FAILED` | 作品或 pattern 校验失败 |
| `COMPOSITION_NOT_FOUND` | 作品标识不存在 |
| `TRACK_NOT_FOUND` | 轨道 id 不存在 |
| `RENDER_FAILED` | 渲染产出不可用 |
| `USAGE_ERROR` | 参数错误 |
| `INTERNAL_ERROR` | 未预期的失败 |

## `check`

校验**全部**作品，一次性报告所有问题而不是只报第一个。任一 error 时退出码 1。

```json
{ "success": true, "works": 8, "compositions": 9, "tracks": 49, "events": 2284,
  "errors": [], "warnings": [] }
```

加载失败的作品记 `WORK_LOAD_FAILED`，但不阻止其他作品可用。

## `list`

按作品目录分组列出标识、标题、bpm、小节数、轨道数与种子。

## `inspect <composition>`

```json
{ "id": "main", "bpm": 96, "bars": 16, "durationSeconds": 40,
  "revision": "5bcfea42e061fd5c", "totalEvents": 387,
  "sections": [{ "id": "intro", "startBar": 0, "bars": 4, "endBar": 4 }],
  "tracks": [{ "id": "kick", "eventCount": 64, "pitchRange": [36, 36],
               "firstEventBar": 0, "lastEventBar": 15 }],
  "capabilities": { "eventInspection": true, "midiExport": true,
                    "offlineRender": true, "stemExport": true,
                    "waveform": false, "samples": [], "limitations": [] } }
```

发现「某条轨静默」最快的手段：看 `eventCount: 0`。

`capabilities` 报告这首作品实际具备的能力，用于回答「为什么不能导出 MIDI /
为什么没有波形」。它是**观测结果而不是限制**：某项为 `false` 只是说明当前拿不到，
不影响作品正常发声。

### `inspect --symbolic`

附加符号分析，不需要渲染音频，适合频繁调用。`silentBars` 是最有用的字段——
完全没有任何事件的小节列表。

## `events <composition>`

小节区间 **0 开始、左闭右开** `[from, to)`。`--limit`（默认 500）限制返回数量，
响应用 `total`、`returned`、`truncated` 说明是否截断。字段见
[composition-api.md](composition-api.md) 的 Render Plan 一节。

```bash
musickit events midnight-drive/main --track piano --from-bar 8 --to-bar 12 --json
```

## `render <composition>`

```bash
musickit render midnight-drive/main                    # -> out/midnight-drive/main.wav
musickit render midnight-drive/main --stems            # + out/midnight-drive/stems/
musickit render midnight-drive/main --stem piano --stem bass
musickit render midnight-drive/main --sample-rate 48000 --bit-depth 24 --tail 3
musickit render midnight-drive/main --no-analyze
```

同时写出 `<名称>.analysis.json`。默认 48 kHz、24-bit、立体声。每个分轨在独立进程
里渲染——这是硬性要求，原因见
[reproducibility.md](../../../docs/music/reproducibility.md)。

## `export <composition>`

写出 `out/<work>/<id>.mid`：format 1、960 PPQ、每轨一条 MIDI 轨加一条 conductor
轨。只导出有音高的事件，纯采样触发与全部效果器都不包含，命令会报告跳过数量。

## `analyze <file.wav>`

报告 `peakDbfs`、`rmsDbfs`、`integratedLufs`（**未加权 RMS 近似**，非 BS.1770
认证）、`clippingSamples`、`silenceRatio`、`dcOffset`、`stereoBalanceDb` 与
可读的 `warnings`。

## `instruments`

列出可用合成器音色与噪声发生器。**改代码前先查，不要猜音色名。**
`pitched: false` 表示噪声类（`white` / `pink` / `brown`），不需要 `note()`。

## `samples`

列出 `shared/samples/` 与 `works/<work>/assets/samples/` 下的音频文件。
**返回空数组是正常的**——框架不捆绑采样。

## `studio`

```bash
musickit studio              # 启动并打开浏览器（默认 3000）
musickit studio -p 4000
musickit studio --no-open
```

启动本地 Web 界面，查看多轨时间轴、钢琴卷帘并试听。**不是编辑器**——修改仍然
通过编辑代码完成。`--json` 模式不阻塞，返回端口信息后立即退出。

## `doctor`

检查 Node 版本、Web Audio 实现、superdough 与作品发现。

## 解析 JSON 的注意事项

Strudel 在 import 时会往 stdout 打一行装饰性 banner。CLI 在 `--json` 模式下把
杂散的 stdout 重定向到 stderr，所以 `musickit check --json | jq .success` 是安全的。
直接调用库而不是走 CLI 时，需要在 import Strudel 之前装同样的守卫
（`packages/cli/src/stdout-guard.ts`）。
