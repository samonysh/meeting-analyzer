# Meeting Analyzer · 会议逐字稿精细化分析工具

<p align="center">
  <img src="./assets/logo/color/logo-256.svg" alt="Meeting Analyzer" width="128" height="128" />
</p>

> 输入一条腾讯会议 / 飞书会议链接，产出结构化分析 JSON、drawio 概要图、Markdown 报告与自包含 HTML 网页。

[English](./README.en.md) · 中文

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org)
[![Skill: SkillHub](https://img.shields.io/badge/SkillHub-Skill-purple)](https://skillhub.cn)

---

## ✨ 特性

- **双平台适配**：腾讯会议（[tmeet-skill](https://skillhub.cn/skills/tmeet-skill)）+ 飞书会议（[lark-cli](https://github.com/larksuite/cli/tree/main/skills/lark-vc)）
- **13 类核心数据结构**：Segment / Utterance / Stage / Topic / KeyPoint / Decision / ActionItem / OpenQuestion / Interaction / Snapshot / ParticipantProfile / Metadata / Summary
- **规则 + LLM 混合分析**：无 API Key 时启发式规则兜底，配置后自动增强
- **多态导出**：结构化 JSON（LLM 消费）、drawio 概要图、Markdown 报告、自包含 HTML 网页
- **可选截图**：结合 `ffmpeg` + pHash 抽取关键时刻画面
- **符合 SkillHub 规范**：可直接打包发布到 [skillhub.cn](https://skillhub.cn)

## 🏗 目录结构

```
meeting-analyzer/
├── SKILL.md              # SkillHub 元数据 + 使用指令（必需）
├── scripts/
│   └── src/              # TypeScript 源码
│       ├── cli.ts        # 命令行入口
│       ├── pipeline.ts   # 6 步主流程
│       ├── adapters/     # 平台适配器（tmeet / lark-vc / link-parser）
│       ├── analyzers/    # 分析器（segmenter / stage / extractor / topic / profiler / summarizer）
│       ├── exporters/    # 导出器（drawio / markdown / html）
│       ├── schemas/      # 数据结构定义
│       ├── snapshot/     # 视频关键帧抽取
│       ├── llm/          # LLM 客户端（可选）
│       └── utils/
├── assets/
│   └── examples/         # 示例数据（含 sample-tencent.json）
├── package.json
├── tsconfig.json
├── README.md · README.en.md
└── LICENSE
```

## 🚀 快速开始

### 1. 安装依赖

```bash
git clone https://github.com/<your-name>/meeting-analyzer.git
cd meeting-analyzer
npm install
```

### 2. Mock 模式（无需 CLI）

```bash
npx tsx scripts/src/cli.ts analyze mock \
  --mock \
  --mock-path assets/examples/sample-tencent.json \
  -o ./output
```

### 3. 真实链接分析

```bash
# 腾讯会议（需已安装并授权 tmeet CLI）
npx tsx scripts/src/cli.ts analyze "https://meeting.tencent.com/dm/xxxxxxxxxxxx"

# 飞书会议（需已安装并授权 lark-cli）
npx tsx scripts/src/cli.ts analyze "https://xxx.feishu.cn/minutes/obcnxxxxxxx" \
  --video ./recording.mp4 \
  -o ./output
```

### 4. 仅检测链接平台

```bash
npx tsx scripts/src/cli.ts detect "https://meeting.tencent.com/..."
```

## 📦 前置依赖

| 依赖 | 用途 | 安装 |
|---|---|---|
| Node.js ≥ 18 | 运行本工具 | [nodejs.org](https://nodejs.org) |
| `tmeet` CLI | 腾讯会议逐字稿 | `npm i -g @tencentcloud/tmeet@latest` 后 `tmeet auth login` |
| `lark-cli` | 飞书会议逐字稿 | 参考 [lark-cli](https://github.com/larksuite/cli) |
| `ffmpeg` | 关键截图抽取（可选） | 系统安装 |

未安装对应 CLI 时，该条链路会给出明确错误提示；用 `--mock` 即可跑通全流程。

## 🧩 输出示例

一次运行会在输出目录生成以下文件（以会议标题命名）：

| 文件 | 用途 |
|---|---|
| `<title>.json` | 完整结构化数据（LLM 输入） |
| `<title>.drawio` | 可在 [draw.io](https://app.diagrams.net) / VS Code drawio 插件打开 |
| `<title>.md` | Markdown 会议纪要 |
| `<title>.html` | 自包含 HTML 网页（内联 CSS，可独立分享） |
| `snapshots/*.jpg` | 关键截图（启用 `--video` 时） |

## 🧠 数据结构

```
Meeting
├── metadata          # 会议元信息
├── segments[]        # 原始逐字稿片段
├── utterances[]      # 合并后的完整发言（含意图/情绪/实体/关键词）
├── stages[]          # 阶段（按时间+话题切分）
├── topics[]          # 主题（跨阶段的语义聚合）
├── key_points[]      # 关键观点（含重要性评分）
├── decisions[]       # 决策
├── action_items[]    # 待办
├── open_questions[]  # 未决问题
├── interactions[]    # 互动关系（问答/反对/追问）
├── snapshots[]       # 关键截图
└── summary           # 整体摘要
```

所有实体通过 ID 互相回指，可切片投喂 LLM 做定向分析。详见 [scripts/src/schemas/meeting.ts](./scripts/src/schemas/meeting.ts)。

## 🛠 开发

```bash
# 类型检查
npm run typecheck

# 编译到 dist/
npm run build

# 直接开发运行
npm run dev -- analyze mock --mock --mock-path assets/examples/sample-tencent.json
```

## 📮 作为 Skill 发布到 SkillHub

本项目结构严格遵循 [SkillHub 发布规范](https://skillhub.cn/tutorials#publish-manage-skill)：

- `SKILL.md`（根目录，YAML frontmatter + Markdown 指令）
- `scripts/`（可执行脚本）
- `assets/`（示例数据、模板）

打包为 zip 上传即可（**排除** `node_modules/`、`dist/`、`output/`、`.git/`）。

## 📄 License

[MIT](./LICENSE) © 2026 meeting-analyzer contributors
