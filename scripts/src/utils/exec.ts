import { exec as execCb } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(execCb);

export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number;
}

export async function runCommand(
  command: string,
  options: { cwd?: string; timeout?: number } = {}
): Promise<ExecResult> {
  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd: options.cwd,
      timeout: options.timeout ?? 120000,
      maxBuffer: 1024 * 1024 * 64,
      encoding: "utf8",
    });
    return { stdout: stdout ?? "", stderr: stderr ?? "", code: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? err.message ?? String(err),
      code: err.code ?? 1,
    };
  }
}

export async function runJsonCommand<T = any>(
  command: string,
  options: { cwd?: string; timeout?: number } = {}
): Promise<T> {
  const result = await runCommand(command, options);
  if (result.code !== 0) {
    throw new Error(
      `Command failed (${result.code}): ${command}\n${result.stderr}`
    );
  }
  const trimmed = result.stdout.trim();
  if (!trimmed) return {} as T;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return { raw: result.stdout } as T;
  }
}

export async function commandExists(cmd: string): Promise<boolean> {
  const probe =
    process.platform === "win32"
      ? `where ${cmd}`
      : `command -v ${cmd}`;
  const result = await runCommand(probe);
  return result.code === 0 && result.stdout.trim().length > 0;
}
