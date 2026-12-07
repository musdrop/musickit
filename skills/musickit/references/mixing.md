# 混音

实测得出的电平目标，以及分轨怎么读。增益链的实现与取舍见
[docs/music/mixing.md](../../../docs/music/mixing.md)。

## 实测对照

`works/midnight-drive` 的分轨测量结果：

| 轨道 | 声部数 | `gainDb` | 实测峰值 |
| --- | --- | --- | --- |
| 底鼓 | 1 | −4.5 | −14.5 dBFS |
| 贝斯 | 1 | −4.7 | −15.4 dBFS |
| 钢琴（三和弦） | 3 | −10 | −10.3 dBFS |
| 铺底（三音） | 3 | −8.3 | −15.0 dBFS |

注意声部数的影响：三音和弦峰值约是单音的 3 倍（+9.5 dB），见
[pitfalls.md](pitfalls.md) 第 3、4 条。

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

按这个配比得到的混音峰值约 **−3 dBFS、0 削波**。

## 不要猜，要测

```bash
npm run render -- my-song/main --stems
npm run --silent analyze -- out/my-song/stems/piano.wav --json
```

看三个字段：`peakDbfs` 对照上表、`clippingSamples` 大于 0 即削波、
`rmsDbfs` 判断整体配比。

## 削波时

**降最响那条轨的 `gainDb`，不要所有轨一起降。** 一起降只是整体变小，相对关系
还是错的。先 `analyze` 找出峰值最高的那条。

## 分轨不等于混音

八条分轨的峰值直接相加会超过 0 dBFS，实际混音可能只有 −3 dBFS——因为各轨峰值
不在同一时刻出现。分轨峰值是那条轨的余量参考，不是混音电平，不要期望
`sum(stems) == mix`。

没有 master limiter，余量由作品自己负责。取舍见
[mixing.md](../../../docs/music/mixing.md)。
