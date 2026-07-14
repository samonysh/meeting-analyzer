import type { MeetingAdapter, RawTranscript, FetchOptions } from "./types.js";
import { TmeetAdapter } from "./tmeet-adapter.js";
import { LarkVcAdapter } from "./lark-vc-adapter.js";
import { parseMeetingLink } from "./link-parser.js";

export const adapters: MeetingAdapter[] = [new TmeetAdapter(), new LarkVcAdapter()];

export function selectAdapter(link: string): MeetingAdapter {
  const parsed = parseMeetingLink(link);
  for (const adapter of adapters) {
    if (adapter.platform === parsed.platform) return adapter;
  }
  throw new Error(
    `无法识别会议链接来源：${link}\n支持的链接：腾讯会议 (meeting.tencent.com / wemeet.qq.com) 或 飞书会议 (*.feishu.cn / *.larksuite.com)`
  );
}

export async function fetchTranscript(link: string, opts: FetchOptions = {}): Promise<RawTranscript> {
  if (opts.useMock) {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const mockPath = opts.mockPath ?? "assets/examples/sample-tencent.json";
    const raw = JSON.parse(readFileSync(resolve(process.cwd(), mockPath), "utf8")) as RawTranscript;
    const adapter = adapters.find((a) => a.platform === raw.platform) ?? adapters[0];
    return adapter.fetchTranscript(link, opts);
  }
  const adapter = selectAdapter(link);
  return adapter.fetchTranscript(link, opts);
}

export { TmeetAdapter, LarkVcAdapter, parseMeetingLink };
export type { MeetingAdapter, RawTranscript, FetchOptions, RawSegment, RawParticipant } from "./types.js";
