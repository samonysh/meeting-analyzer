# Meeting Analyzer

<p align="center">
  <img src="./assets/logo/color/logo-256.svg" alt="Meeting Analyzer" width="128" height="128" />
</p>

> Turn a Tencent Meeting or Feishu Meeting link into structured analysis JSON, a drawio overview diagram, a Markdown report, and a self-contained HTML page.

English · [中文](./README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org)
[![Skill: SkillHub](https://img.shields.io/badge/SkillHub-Skill-purple)](https://skillhub.cn)

---

## ✨ Features

- **Dual-platform adapter**: Tencent Meeting ([tmeet-skill](https://skillhub.cn/skills/tmeet-skill)) + Feishu Meeting ([lark-cli](https://github.com/larksuite/cli/tree/main/skills/lark-vc))
- **13 core data structures**: Segment / Utterance / Stage / Topic / KeyPoint / Decision / ActionItem / OpenQuestion / Interaction / Snapshot / ParticipantProfile / Metadata / Summary
- **Rules + LLM hybrid analysis**: heuristics work out-of-the-box, LLM enhancement kicks in when an API key is configured
- **Multi-format export**: structured JSON (LLM-ready), drawio overview diagram, Markdown report, self-contained HTML page
- **Optional snapshots**: extract key frames from recordings with `ffmpeg` + pHash
- **SkillHub-compliant layout**: publish directly to [skillhub.cn](https://skillhub.cn)

## 🏗 Layout

```
meeting-analyzer/
├── SKILL.md              # SkillHub metadata + instructions (required)
├── scripts/
│   └── src/              # TypeScript sources
│       ├── cli.ts        # CLI entry
│       ├── pipeline.ts   # 6-step orchestration
│       ├── adapters/     # Platform adapters (tmeet / lark-vc / link-parser)
│       ├── analyzers/    # Segmenter / stage / extractor / topic / profiler / summarizer
│       ├── exporters/    # drawio / markdown / html
│       ├── schemas/      # Type definitions
│       ├── snapshot/     # Video keyframe extractor
│       ├── llm/          # LLM client (optional)
│       └── utils/
├── assets/
│   └── examples/         # Sample data (sample-tencent.json etc.)
├── package.json
├── tsconfig.json
├── README.md · README.en.md
└── LICENSE
```

## 🚀 Quick Start

### 1. Install

```bash
git clone https://github.com/<your-name>/meeting-analyzer.git
cd meeting-analyzer
npm install
```

### 2. Mock mode (no CLI needed)

```bash
npx tsx scripts/src/cli.ts analyze mock \
  --mock \
  --mock-path assets/examples/sample-tencent.json \
  -o ./output
```

### 3. Real link

```bash
# Tencent Meeting (tmeet CLI must be installed & authorized)
npx tsx scripts/src/cli.ts analyze "https://meeting.tencent.com/dm/xxxxxxxxxxxx"

# Feishu Meeting (lark-cli must be installed & authorized)
npx tsx scripts/src/cli.ts analyze "https://xxx.feishu.cn/minutes/obcnxxxxxxx" \
  --video ./recording.mp4 \
  -o ./output
```

### 4. Detect link platform only

```bash
npx tsx scripts/src/cli.ts detect "https://meeting.tencent.com/..."
```

## 📦 Prerequisites

| Dependency | Purpose | Install |
|---|---|---|
| Node.js ≥ 18 | Runtime | [nodejs.org](https://nodejs.org) |
| `tmeet` CLI | Tencent Meeting transcript | `npm i -g @tencentcloud/tmeet@latest`, then `tmeet auth login` |
| `lark-cli` | Feishu Meeting transcript | See [lark-cli](https://github.com/larksuite/cli) |
| `ffmpeg` | Key-frame extraction (optional) | System package |

Missing CLIs are reported clearly; use `--mock` to run the full pipeline offline.

## 🧩 Output

Each run writes the following files (named after the meeting title) into the output directory:

| File | Purpose |
|---|---|
| `<title>.json` | Full structured payload (LLM input) |
| `<title>.drawio` | Open in [draw.io](https://app.diagrams.net) or the VS Code drawio extension |
| `<title>.md` | Markdown meeting notes |
| `<title>.html` | Self-contained HTML page (inline CSS, shareable) |
| `snapshots/*.jpg` | Key snapshots (when `--video` is provided) |

## 🧠 Data Model

```
Meeting
├── metadata          # Meeting metadata
├── segments[]        # Raw transcript segments
├── utterances[]      # Merged utterances (intent / sentiment / entities / keywords)
├── stages[]          # Time + topic segmentation
├── topics[]          # Cross-stage semantic clusters
├── key_points[]      # Key points with importance scores
├── decisions[]       # Decisions
├── action_items[]    # Action items
├── open_questions[]  # Open questions
├── interactions[]    # Q&A / disagreement / follow-up links
├── snapshots[]       # Key snapshots
└── summary           # Overall summary
```

Every entity references others by ID, so you can slice the payload and feed only the relevant part to your LLM. See [scripts/src/schemas/meeting.ts](./scripts/src/schemas/meeting.ts).

## 🛠 Development

```bash
# Type check
npm run typecheck

# Build to dist/
npm run build

# Dev mode
npm run dev -- analyze mock --mock --mock-path assets/examples/sample-tencent.json
```

## 📮 Publishing as a SkillHub Skill

This repo strictly follows the [SkillHub publishing spec](https://skillhub.cn/tutorials#publish-manage-skill):

- `SKILL.md` at the repo root (YAML frontmatter + Markdown instructions)
- `scripts/` for executable code
- `assets/` for sample data / templates

Zip the folder (**excluding** `node_modules/`, `dist/`, `output/`, `.git/`) and upload.

## 📄 License

[MIT](./LICENSE) © 2026 meeting-analyzer contributors
