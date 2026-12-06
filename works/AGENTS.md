# Music Creation Guidelines

用代码、乐理、合成、采样、信号处理和外部音频工具的任何组合来创作音乐。

## 作品组织

- 每个作品一个目录 `works/<work-id>/`，内含入口 `index.ts`，默认导出
  `defineProject({ compositions: [...] })` 或单个 `Composition`。
- `works/` 下的一级子目录就是作品列表——**不需要维护全局注册表**。新增目录即注册，
  删除目录即取消注册。
- 内部结构自行决定：简单作品一个 `index.ts` 就够，复杂作品可以拆
  `compositions/` `tracks/` `sections/` `patterns/` `instruments/` `effects/`
  `algorithms/` `scripts/` `assets/`。
- 作品私有素材与算法留在作品目录；确实需要跨作品复用时放进 `shared/`。

完整标识是 `<work-id>/<composition-id>`，因此不同作品可以有同名 Composition。

## 创作自由

**不受预定义函数或音乐模式限制。** 可以用原生 Strudel 函数、任意
TypeScript/JavaScript、第三方库、自定义合成、DSP 和外部工具；可以自己实现新乐器、
效果器、生成式系统、节奏模型或乐理算法。没有指定的流派、和声体系、曲式、调律体系、
节奏网格或合成方法。

## 框架边界

框架规定作品**如何被加载、播放、检查和导出**，不规定音乐**必须怎么写**。
优先在作品目录内扩展；缺少集成能力时先用替代方案，或描述所需的框架扩展。
不要为了让某个工具满意而简化音乐。

## 验证

用相关命令检查、试听、渲染和分析，流程见
[`skills/musickit/SKILL.md`](../skills/musickit/SKILL.md)。

**技术诊断是信息，不是普遍的艺术规则。** 实验音乐可以故意用噪声，环境音乐可以有
大段静音，失真可以是声音设计目标——这些都不是错误。针对性修改时保留无关素材。

## 音乐工程约定

小节索引在代码与 CLI 里从 0 开始，只有 Studio 显示从 1 开始；区间左闭右开
`[from, to)`。一个 Strudel cycle 等于一个小节。
