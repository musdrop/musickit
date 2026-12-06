# 模板

每个模板是一个可直接运行的 MusicKit 项目骨架，由 `create-musickit` 复制生成。

```
npm create musickit my-music --template lofi
```

## 为什么模板的 package.json 带 .tmpl 后缀

仓库根的 `pnpm-workspace.yaml` 包含 `templates/*`。若模板里放普通的
`package.json`，pnpm 会把它们当成 workspace 成员，并把依赖指向
`workspace:*`——但模板是给**最终用户**用的，必须指向 npm 上的具体版本。

用 `.tmpl` 后缀有两个作用：

1. pnpm 不会把它识别为包
2. 脚手架复制时去掉后缀并替换 `{{projectName}}` 等占位符

模板的 `AGENTS.md` 和 `README.md` 是**面向用户**的中文说明，不要改成仓库内部
风格的文档。

## 现有模板

| 名称 | 风格 | 特点 |
| --- | --- | --- |
| `basic` | 基础 | 单文件、5 轨、8 小节。适合第一次接触 |
| `lofi` | Lo-fi | 慢速、room 混响、种子化随机掉拍 |
| `electronic` | 电子 | 四踩底鼓、16 分音符、Euclid 节奏 |
| `sound-design` | 声音设计 | 无音高为主，演示程序化音效与包络 |

新增模板时记得同步 `packages/create-musickit/src/scaffold.js` 里的
`TEMPLATES` 表，否则命令行不会列出它。
