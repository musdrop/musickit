# 混音

`gainDb` 与 `.gain()` 的实际行为，以及实测得出的电平目标。

## 计算规则

```
最终增益 = dbToGain(track.gainDb ?? 0) × (pattern .gain() ?? 1)
```

两个因子相乘。所以：

- pattern 没写 `.gain()` 时，`gainDb` 依然生效
- 同时写 `gainDb: -6` 和 `.gain(0.5)`，结果是 −12 dB，不是 −6 dB

## 多声部 ≈ +9.5 dB

三音和弦的峰值约是单音的 3 倍，即 **+9.5 dB**。

实测对照（`works/midnight-drive`）：

| 轨道 | 声部数 | 需要的 `gainDb` | 实测峰值 |
| --- | --- | --- | --- |
| 底鼓 | 1 | −3 | −14.5 dBFS |
| 贝斯 | 1 | −4.7 | −15.4 dBFS |
| 钢琴（三和弦） | 3 | −10 | −10.3 dBFS |
| 铺底（三音） | 3 | −8.3 | −15.0 dBFS |

**给单音轨加和弦时，预期峰值跳约 9.5 dB，记得补偿。**

## 目标电平

| 轨道角色 | 目标峰值 |
| --- | --- |
| 底鼓 | −14 dBFS |
| 军鼓 | −19 dBFS |
| 踩镲 | −26 dBFS |
| 贝斯 | −15 dBFS |
| 和弦键盘 | −10 dBFS |
| 铺底 | −15 dBFS |
| 主旋律 | −20 dBFS |
| 打击乐 | −20 dBFS |

按这个配比得到的混音是 **−2 dBFS 峰值、0 削波**。

## 不要猜，要测

```bash
npm run render -- my-song/main --stems
npm run analyze -- out/my-song/stems/piano.wav --json
```

看三个字段：

- `peakDbfs` —— 峰值，对照上表
- `clippingSamples` —— 大于 0 就是削波
- `rmsDbfs` —— 平均响度，判断整体配比

## 削波时怎么办

**降最响那条轨的 `gainDb`，不要所有轨一起降。**

一起降只是整体变小，相对关系还是错的，该突出的还是不突出。
先 `analyze` 找出哪条轨峰值最高，降它。

## 分轨不等于混音

把八条分轨的峰值直接相加会超过 0 dBFS，但实际混音可能只有 −2 dBFS——
因为各轨峰值不在同一时刻出现。

所以：
- 分轨峰值是那条轨的余量参考，不是混音电平
- 不要期望 `sum(stems) == mix`

## 没有总线限制器

当前版本没有 master limiter。余量是作品自己的责任，混音要留 2–3 dB。
