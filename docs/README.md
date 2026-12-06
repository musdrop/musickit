# 文档索引

MusicKit 的文档分两层：**仓库开发**用 `docs/`，**用户写音乐**用
`skills/musickit/`。

---

## 我要…

### 第一次跑起来

| 我想 | 看 |
| --- | --- |
| 了解这个项目是做什么的 | [../README.md](../README.md) |
| 快速跑一个示例 | [../README.md](../README.md)「快速开始」 |
| 知道代码怎么组织 | [../AGENTS.md](../AGENTS.md)「仓库结构」 |

### 使用 MusicKit 做音乐

| 我想 | 看 |
| --- | --- |
| 学会写一个作品 | [../skills/musickit/SKILL.md](../skills/musickit/SKILL.md) |
| 知道怎么验证改动 | [workflow.md](../skills/musickit/references/workflow.md) |
| 查 API 的每个字段 | [composition-api.md](../skills/musickit/references/composition-api.md) |
| 查 Strudel 语法与音色 | [strudel-patterns.md](../skills/musickit/references/strudel-patterns.md) |
| 让段落真正听起来不同 | [arrangement.md](../skills/musickit/references/arrangement.md) |
| 调音量、修削波 | [mixing.md](../skills/musickit/references/mixing.md) |
| 排查「没声音」这类问题 | [pitfalls.md](../skills/musickit/references/pitfalls.md) |
| 查命令的 JSON 输出格式 | [cli.md](../skills/musickit/references/cli.md) |
| 在浏览器里看和听 | [studio.md](studio.md) |

### 开发 MusicKit

| 我想 | 看 |
| --- | --- |
| 跑通验证、知道哪些坑不能踩 | [../AGENTS.md](../AGENTS.md) |
| 在本地测试脚手架产物 | [local-development.md](local-development.md) |
| 改混音相关的代码 | [mixing.md](mixing.md) |
| 写回归测试 | [reproducibility.md](reproducibility.md) |
| 改 Studio | [studio.md](studio.md) |
| 理解技术选型的证据 | [phase-0-validation.md](phase-0-validation.md) |
| 发布到 npm | [releasing.md](releasing.md) |
| 首次推送仓库 / 注册 npm | [go-live.md](go-live.md) |
| 确认许可证义务 | [licensing.md](licensing.md) |

---

## 按类型

### 参考（查事实）

| 文档 | 内容 | 时效 |
| --- | --- | --- |
| [composition-api.md](../skills/musickit/references/composition-api.md) | 全部字段、校验规则、诊断码 | 随代码维护 |
| [cli.md](../skills/musickit/references/cli.md) | 命令、JSON 结构、错误类型 | 随代码维护 |
| [strudel-patterns.md](../skills/musickit/references/strudel-patterns.md) | mini-notation、音色、随机 | 随代码维护 |

### 说明（解释为什么）

| 文档 | 内容 |
| --- | --- |
| [pitfalls.md](../skills/musickit/references/pitfalls.md) | 全部已知陷阱，按「踩到概率 × 排查难度」排序 |
| [mixing.md](../skills/musickit/references/mixing.md) | 电平、和弦补偿、目标峰值 |
| [arrangement.md](../skills/musickit/references/arrangement.md) | 段落编排的两种方式与验证 |
| [reproducibility.md](reproducibility.md) | 什么可复现、什么不可、为什么 |
| [studio.md](studio.md) | Studio 架构、ESM 缓存问题与子进程方案 |
| [phase-0-validation.md](phase-0-validation.md) | 八个技术未知项的验证证据 |
| [licensing.md](licensing.md) | AGPL 的实际义务，不只是形式 |

### 操作（照着做）

| 文档 | 内容 |
| --- | --- |
| [workflow.md](../skills/musickit/references/workflow.md) | 验证循环、新增与修改的完整流程 |
| [local-development.md](local-development.md) | 本地开发、三种测试脚手架的方式 |
| [releasing.md](releasing.md) | 版本、打包、发布、出问题时怎么办 |
| [go-live.md](go-live.md) | 首次推送 GitHub、注册 npm、上线清单 |

---

## 职责边界

避免重复：每份文档只负责一件事。

| 文档 | 读者 | 只讲 |
| --- | --- | --- |
| `README.md` | 第一次接触的人 | 是什么、多快能跑、为什么这么设计 |
| `skills/musickit/SKILL.md` | 通用 agent（跨项目） | 怎么写音乐的方法论，不绑定本项目 |
| `templates/*/AGENTS.md` | 该项目的 agent | 本项目的具体命令与约定 |
| `AGENTS.md` | 框架开发者 | 怎么改 MusicKit 本身 |
| `docs/*` | 需要深度的人 | 单一主题的实测依据 |
| `skills/.../references/*` | 查阅事实的人 | 字段、命令、陷阱清单 |

---

## 写作约定

这些文档的**实测数据**优先于正文叙述。凡是写了具体数字的地方
（−9.5 dB、`[0,0,3,3]`、`679 个削波样本`）都是跑出来的，不是估的。

新增文档时：

1. 判断它属于「参考 / 说明 / 操作」哪一类，加到对应表格
2. 如果是实测结论，注明测的环境（版本、平台）
3. 如果结论可被测试锁定，同时加测试——只写文档会随代码腐烂
