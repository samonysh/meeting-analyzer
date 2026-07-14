import * as fs from "node:fs";
import * as path from "node:path";

export interface AppConfig {
  outputDir: string;
  videoPath?: string;
  useMock: boolean;
  mockPath?: string;
  enableSnapshots: boolean;
  enableLlm: boolean;
  llmApiKey?: string;
  llmBaseUrl?: string;
  llmModel?: string;
}

export function resolveConfig(cliArgs: Partial<AppConfig> = {}): AppConfig {
  const outputDir = cliArgs.outputDir ?? "./output";
  return {
    outputDir: path.resolve(outputDir),
    videoPath: cliArgs.videoPath,
    useMock: cliArgs.useMock ?? false,
    mockPath: cliArgs.mockPath,
    enableSnapshots: cliArgs.enableSnapshots ?? false,
    enableLlm: cliArgs.enableLlm ?? false,
    llmApiKey: cliArgs.llmApiKey ?? process.env.MEETING_LLM_API_KEY,
    llmBaseUrl: cliArgs.llmBaseUrl ?? process.env.MEETING_LLM_BASE_URL,
    llmModel: cliArgs.llmModel ?? process.env.MEETING_LLM_MODEL,
  };
}

export function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function writeText(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  ensureDir(dir);
  fs.writeFileSync(filePath, content, "utf8");
}

export function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
}
