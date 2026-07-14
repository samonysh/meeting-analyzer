import * as path from "node:path";
import type { Meeting } from "./schemas/meeting.js";
import { fetchTranscript } from "./adapters/index.js";
import { analyzeTranscript } from "./analyzers/index.js";
import { extractSnapshots } from "./snapshot/extractor.js";
import { exportDrawio, exportMarkdown, exportHtml } from "./exporters/index.js";
import { createLlmClient } from "./llm/client.js";
import type { AppConfig } from "./config.js";
import { ensureDir, writeText, safeName } from "./config.js";

export interface PipelineResult {
  meeting: Meeting;
  outputs: {
    jsonPath: string;
    drawioPath: string;
    markdownPath: string;
    htmlPath: string;
    snapshotDir?: string;
  };
}

export async function runPipeline(link: string, config: AppConfig): Promise<PipelineResult> {
  console.log(`[1/6] 解析会议链接并获取逐字稿：${link}`);
  const raw = await fetchTranscript(link, {
    useMock: config.useMock,
    mockPath: config.mockPath,
  });
  console.log(`  → 平台：${raw.platform} | 标题：${raw.title} | 片段数：${raw.segments.length}`);

  console.log("[2/6] 分析逐字稿，构建结构化数据...");
  const llm = config.enableLlm
    ? createLlmClient({
        apiKey: config.llmApiKey,
        baseUrl: config.llmBaseUrl,
        model: config.llmModel,
      })
    : undefined;
  const meeting = await analyzeTranscript(raw, { llm });
  console.log(`  → 阶段：${meeting.stages.length} | 决策：${meeting.decisions.length} | 待办：${meeting.action_items.length} | 关键观点：${meeting.key_points.length}`);

  const baseName = safeName(meeting.metadata.title || "meeting");
  const outDir = config.outputDir;
  ensureDir(outDir);

  console.log("[3/6] 抽取关键截图...");
  if (config.enableSnapshots && config.videoPath) {
    const snapDir = path.join(outDir, "snapshots");
    ensureDir(snapDir);
    const snaps = await extractSnapshots(meeting, {
      videoPath: config.videoPath,
      outputDir: snapDir,
    });
    console.log(`  → 截图数量：${snaps.length}`);
  } else {
    console.log("  → 跳过（未提供视频文件或未启用截图）");
  }

  console.log("[4/6] 导出结构化 JSON...");
  const jsonPath = path.join(outDir, `${baseName}.json`);
  writeText(jsonPath, JSON.stringify(meeting, null, 2));

  console.log("[5/6] 生成 drawio 概要图...");
  const drawioPath = path.join(outDir, `${baseName}.drawio`);
  writeText(drawioPath, exportDrawio(meeting));

  console.log("[6/6] 生成 Markdown 与 HTML 报告...");
  const markdownPath = path.join(outDir, `${baseName}.md`);
  writeText(markdownPath, exportMarkdown(meeting, {
    drawioFileRelPath: `${baseName}.drawio`,
  }));

  const htmlPath = path.join(outDir, `${baseName}.html`);
  writeText(htmlPath, exportHtml(meeting, {
    drawioImagePath: `${baseName}.drawio.svg`,
  }));

  console.log("\n✅ 分析完成！产物文件：");
  console.log(`   JSON  : ${jsonPath}`);
  console.log(`   Drawio: ${drawioPath}`);
  console.log(`   MD    : ${markdownPath}`);
  console.log(`   HTML  : ${htmlPath}`);

  return {
    meeting,
    outputs: { jsonPath, drawioPath, markdownPath, htmlPath },
  };
}
