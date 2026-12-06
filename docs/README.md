# 文档索引

MusicKit 文档分两层：`docs/` 面向框架开发，`skills/musickit/` 面向音乐创作。

## 文档职责

| 文档 | 读者 | 内容范围 |
| --- | --- | --- |
| [`../README.md`](../README.md) | 初次接触者 | 项目定位、快速开始、设计概览 |
| [`../AGENTS.md`](../AGENTS.md) | 框架开发者 | 仓库结构、开发约定、实测陷阱 |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | 贡献者 | 提交流程、代码规范 |
| `skills/musickit/SKILL.md` | 通用 Coding Agent | 音乐创作方法论，不绑定具体项目 |
| `templates/*/AGENTS.md` | 项目内的 Agent | 该项目专属的命令与约定 |
| `docs/*` | 框架开发者 | 单一主题的深入说明 |
| `skills/musickit/references/*` | 查询事实者 | 字段、命令、陷阱的权威清单 |

同一内容只在一处维护，其他位置引用。新增文档前先确认现有文档是否已覆盖。

## docs/

| 文档 | 内容 |
| --- | --- |
| [go-live.md](go-live.md) | 上线检查清单：GitHub 仓库、npm 账号、发布前确认项 |
| [releasing.md](releasing.md) | 版本管理、打包、发布、异常回滚 |
| [local-development.md](local-development.md) | 本地开发流程、三种验证脚手架产物的方式 |
| [studio.md](studio.md) | Studio 架构、服务端职责、热更新实现 |
| [mixing.md](mixing.md) | 增益链实现、历史缺陷、总线处理的取舍 |
| [reproducibility.md](reproducibility.md) | 确定性边界：哪些可复现，哪些不可及原因 |
| [phase-0-validation.md](phase-0-validation.md) | 技术验证记录：八个关键未知项的实测结论 |
| [licensing.md](licensing.md) | 许可证义务、依赖许可状况、素材授权要求 |

## skills/musickit/references/

| 文档 | 内容 |
| --- | --- |
| [workflow.md](../skills/musickit/references/workflow.md) | 验证循环、新建与修改作品的完整流程 |
| [composition-api.md](../skills/musickit/references/composition-api.md) | Composition、Track、Section 全部字段与校验规则 |
| [strudel-patterns.md](../skills/musickit/references/strudel-patterns.md) | mini-notation 语法、可用音色、种子化随机 |
| [arrangement.md](../skills/musickit/references/arrangement.md) | 曲式编排：`arrange` 与 `mask` 的适用场景 |
| [mixing.md](../skills/musickit/references/mixing.md) | 电平计算、和弦补偿、目标峰值、削波处理 |
| [pitfalls.md](../skills/musickit/references/pitfalls.md) | 已知陷阱清单，按发生概率与排查难度排序 |
| [cli.md](../skills/musickit/references/cli.md) | 命令全集、JSON 输出结构、错误类型 |

## 写作约定

文档描述**系统当前的状态**，不记录开发过程。

具体要求：

- **不用时间性表述。** 避免"目前""已经改为""此前是"。直接写系统现在如何工作。
- **不写对话内容。** 不出现面向读者的指示句。用陈述句说明事实。
- **不重复。** 同一概念只有一个权威位置，其他位置用链接引用。
- **结论附证据。** 涉及具体数值时注明来源（实测、规格条款、代码位置）。
  无法验证的推测不写入。

`pnpm check:docs` 强制检查以下各项：

- 相对链接指向存在的文件
- 文中提到的 `musickit` 子命令真实存在
- 无占位符、过期数据、TODO
- 无第二人称指示与对话式措辞
- `docs/` 下每个文件在本文档中被索引
- `skills/.../references/` 与 `SKILL.md` 双向对应
