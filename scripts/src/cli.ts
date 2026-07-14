#!/usr/bin/env node
import { Command } from "commander";
import { runPipeline } from "./pipeline.js";
import { resolveConfig } from "./config.js";
import { parseMeetingLink } from "./adapters/link-parser.js";

const program = new Command();

program
  .name("meeting-analyzer")
  .description("会议逐字稿精细化分析工具：输入会议链接，输出结构化分析、drawio 概要图、Markdown/HTML 报告")
  .version("1.0.0");

program
  .command("analyze <link>")
  .description("分析会议：输入腾讯会议或飞书会议链接，生成结构化数据与可视化报告")
  .option("-o, --output <dir>", "输出目录", "./output")
  .option("--video <path>", "会议录制视频本地路径（用于抽取关键截图）")
  .option("--no-snapshots", "禁用截图抽取")
  .option("--mock", "使用 mock 数据（不调用真实 CLI）")
  .option("--mock-path <path>", "mock 数据文件路径")
  .option("--llm", "启用 LLM 增强分析（需配置 API Key）")
  .action(async (link: string, opts: any) => {
    try {
      const config = resolveConfig({
        outputDir: opts.output,
        videoPath: opts.video,
        useMock: opts.mock ?? false,
        mockPath: opts.mockPath,
        enableSnapshots: opts.snapshots && !!opts.video,
        enableLlm: opts.llm ?? false,
      });
      await runPipeline(link, config);
    } catch (err: any) {
      console.error("\n❌ 分析失败：", err.message ?? err);
      process.exit(1);
    }
  });

program
  .command("detect <link>")
  .description("检测会议链接所属平台（不执行分析）")
  .action((link: string) => {
    const parsed = parseMeetingLink(link);
    console.log(JSON.stringify(parsed, null, 2));
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err);
  process.exit(1);
});
