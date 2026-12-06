# 许可证

本文记录依赖许可状况与分发义务。工程层面的尽调记录，不构成法律意见。

## 依赖许可

| 包 | 版本 | 许可证 |
| --- | --- | --- |
| `@strudel/core` | 1.3.0 | AGPL-3.0-or-later |
| `@strudel/mini` | 1.3.0 | AGPL-3.0-or-later |
| `superdough` | 1.4.0 | AGPL-3.0-or-later |
| `node-web-audio-api` | 2.3.0 | MIT |
| `commander` | 12.x | MIT |
| `zod` | 3.x | MIT |

数据来自依赖树中各 `package.json` 的 `license` 字段。

## 采用 AGPL-3.0-or-later 的原因

MusicKit 直接 import Strudel 与 superdough，并组合为单一程序：
Strudel 的 pattern 数据编译为 Render Plan，送入 superdough 的合成图，
在同一进程内构成同一作品。

将代码拆分为多个 npm 包不能免除义务（规格 §19.2）。组合后的整体被分发，
AGPL 的源码提供与下游许可条款适用，因此 MusicKit 采用相同许可证。

### 具体义务

- 分发 MusicKit 或基于它构建的产品，需以 AGPL 提供对应源码。
- **作为网络服务提供时触发 AGPL §13**：远程与之交互的用户必须能获得源码。
  托管类产品最易忽略此项。
- 修改需以相同条款发布。

### 替代方案

若需要宽松许可证或闭源分发，应替换 Strudel/superdough 层。
引擎位于 `PatternAdapter` 与 `@musickit/strudel` 包边界之后（§8.2），
该边界既是架构隔离，也是许可证隔离的前提。

注意：仅包装不构成隔离，必须实际移除 Strudel 依赖。

## 音频素材

采样、SoundFont 与多采样乐器具有独立的版权与分发条款，与软件许可证无关。

向 `public/samples/` 添加文件前需记录：

- 来源、作者、许可证
- 是否允许再分发
- 文件哈希

规格 §9.4 的素材清单格式包含 `license`、来源与哈希字段。

当前版本不包含任何内置采样，示例中的打击乐全部由合成器生成。

## 后续事项

- 为脚手架添加机器可读的素材许可清单
- 新增 `@strudel/*` 子包时逐个核验许可，该系列不保证统一
- 依赖升级时重新核对，上游许可变更对未审计的项目是静默破坏
