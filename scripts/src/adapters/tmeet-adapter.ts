import { runCommand, runJsonCommand, commandExists } from "../utils/exec.js";
import type { MeetingAdapter, RawTranscript, FetchOptions, RawSegment, RawParticipant } from "./types.js";
import { parseMeetingLink } from "./link-parser.js";

interface TmeetRecord {
  meeting_record_id: string;
  record_file_id: string;
  subject: string;
  start_time?: number;
  end_time?: number;
}

interface TmeetRecordListResp {
  data?: {
    meeting_record_list?: TmeetRecord[];
    next_page_token?: string;
  };
}

interface TmeetParagraph {
  start_time?: number;
  end_time?: number;
  speaker?: string;
  user_name?: string;
  content?: string;
  text?: string;
}

interface TmeetTranscriptResp {
  data?: {
    paragraphs?: TmeetParagraph[];
    content?: string;
  };
}

interface TmeetRecordDetailResp {
  data?: {
    record_files?: Array<{
      record_file_id: string;
      download_urls?: Array<{ url: string }>;
      download_url?: string;
    }>;
  };
}

interface TmeetMeetingResp {
  data?: {
    meeting_info?: {
      meeting_id: string;
      meeting_code: string;
      subject: string;
      start_time?: number;
      end_time?: number;
    };
    meeting?: {
      meeting_id: string;
      meeting_code: string;
      subject: string;
      start_time?: number;
      end_time?: number;
    };
  };
}

export class TmeetAdapter implements MeetingAdapter {
  readonly platform = "tencent_meeting" as const;

  matchLink(link: string): boolean {
    return parseMeetingLink(link).platform === "tencent_meeting";
  }

  async fetchTranscript(link: string, opts: FetchOptions = {}): Promise<RawTranscript> {
    if (opts.useMock) {
      return loadMock(opts.mockPath ?? "assets/examples/sample-tencent.json");
    }

    const exists = await commandExists("tmeet");
    if (!exists) {
      throw new Error(
        "未检测到 tmeet 命令。请先安装：npm install -g @tencentcloud/tmeet@latest，并执行 tmeet auth login 完成授权。"
      );
    }

    const parsed = parseMeetingLink(link);
    const meetingId = await this.resolveMeetingId(parsed);
    if (!meetingId) {
      throw new Error(`无法从链接解析出腾讯会议 meeting_id：${link}`);
    }

    const recordFileId = await this.resolveRecordFileId(meetingId, opts);
    if (!recordFileId) {
      throw new Error(`未找到会议 ${meetingId} 的云端录制文件，无法提取逐字稿。请确认会议已开启云录制。`);
    }

    const meetingInfo = await this.fetchMeetingInfo(meetingId, opts);
    const segments = await this.fetchTranscriptParagraphs(recordFileId, opts);
    const recordingUrl = await this.tryFetchRecordingUrl(recordFileId, opts);

    const participants = deriveParticipants(segments);

    return {
      platform: this.platform,
      meetingId,
      meetingCode: meetingInfo?.meeting_code,
      title: meetingInfo?.subject ?? `腾讯会议 ${meetingId}`,
      startTime: meetingInfo?.start_time ? new Date(meetingInfo.start_time * 1000).toISOString() : undefined,
      endTime: meetingInfo?.end_time ? new Date(meetingInfo.end_time * 1000).toISOString() : undefined,
      language: "zh-CN",
      recordingUrl,
      segments,
      participants,
    };
  }

  async fetchRecordingUrl(link: string, opts: FetchOptions = {}): Promise<string | undefined> {
    const parsed = parseMeetingLink(link);
    const meetingId = await this.resolveMeetingId(parsed);
    if (!meetingId) return undefined;
    const recordFileId = await this.resolveRecordFileId(meetingId, opts);
    if (!recordFileId) return undefined;
    return this.tryFetchRecordingUrl(recordFileId, opts);
  }

  private async resolveMeetingId(parsed: ReturnType<typeof parseMeetingLink>): Promise<string | undefined> {
    if (parsed.meetingId) return parsed.meetingId;
    if (parsed.meetingCode) {
      const resp = await runJsonCommand<TmeetMeetingResp>(
        `tmeet meeting get --meeting-code ${parsed.meetingCode} --compact`
      );
      return resp.data?.meeting_info?.meeting_id ?? resp.data?.meeting?.meeting_id;
    }
    return undefined;
  }

  private async fetchMeetingInfo(meetingId: string, _opts: FetchOptions): Promise<{
    meeting_id: string;
    meeting_code: string;
    subject: string;
    start_time?: number;
    end_time?: number;
  } | undefined> {
    try {
      const resp = await runJsonCommand<TmeetMeetingResp>(
        `tmeet meeting get --meeting-id ${meetingId} --compact`
      );
      return resp.data?.meeting_info ?? resp.data?.meeting;
    } catch {
      return undefined;
    }
  }

  private async resolveRecordFileId(meetingId: string, opts: FetchOptions): Promise<string | undefined> {
    let pageToken = "";
    for (let i = 0; i < 10; i++) {
      const tokenArg = pageToken ? ` --page-token ${pageToken}` : "";
      const resp = await runJsonCommand<TmeetRecordListResp>(
        `tmeet record list --meeting-id ${meetingId} --page-size 30 --compact${tokenArg}`,
        { timeout: opts.timeout }
      );
      const records = resp.data?.meeting_record_list ?? [];
      if (records.length > 0) return records[0].record_file_id;
      pageToken = resp.data?.next_page_token ?? "";
      if (!pageToken) break;
    }
    return undefined;
  }

  private async fetchTranscriptParagraphs(recordFileId: string, opts: FetchOptions): Promise<RawSegment[]> {
    try {
      const resp = await runJsonCommand<TmeetTranscriptResp>(
        `tmeet record transcript-paragraphs --record-file-id ${recordFileId} --compact`,
        { timeout: opts.timeout }
      );
      const paragraphs = resp.data?.paragraphs ?? [];
      if (paragraphs.length > 0) {
        return paragraphs.map((p) => ({
          speaker_id: normalizeSpeaker(p.speaker ?? p.user_name ?? "Speaker"),
          speaker_name: p.user_name,
          start_ts: p.start_time ?? 0,
          end_ts: p.end_time ?? (p.start_time ?? 0) + 1,
          text: p.content ?? p.text ?? "",
        }));
      }
    } catch {
      // fall through to text format
    }
    return this.fetchTranscriptText(recordFileId, opts);
  }

  private async fetchTranscriptText(recordFileId: string, opts: FetchOptions): Promise<RawSegment[]> {
    const result = await runCommand(
      `tmeet record transcript-get --record-file-id ${recordFileId} --format text`,
      { timeout: opts.timeout }
    );
    if (result.code !== 0) {
      throw new Error(`获取逐字稿失败：${result.stderr}`);
    }
    return parsePlainTextTranscript(result.stdout);
  }

  private async tryFetchRecordingUrl(recordFileId: string, opts: FetchOptions): Promise<string | undefined> {
    try {
      const resp = await runJsonCommand<TmeetRecordDetailResp>(
        `tmeet record address --record-file-id ${recordFileId} --compact`,
        { timeout: opts.timeout }
      );
      const files = resp.data?.record_files ?? [];
      const first = files[0];
      if (first?.download_url) return first.download_url;
      if (first?.download_urls?.length) return first.download_urls[0].url;
    } catch {
      // recording url is optional
    }
    return undefined;
  }
}

export function parsePlainTextTranscript(text: string): RawSegment[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const segments: RawSegment[] = [];
  const tsRe = /\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*(.+?):\s*(.*)/;
  for (const line of lines) {
    const m = line.match(tsRe);
    if (!m) continue;
    const h = m[3] ? parseInt(m[1], 10) : 0;
    const min = m[3] ? parseInt(m[2], 10) : parseInt(m[1], 10);
    const sec = m[3] ? parseInt(m[3], 10) : parseInt(m[2], 10);
    const start = h * 3600 + min * 60 + sec;
    const speaker = normalizeSpeaker(m[4]);
    segments.push({
      speaker_id: speaker,
      speaker_name: m[4],
      start_ts: start,
      end_ts: start + 2,
      text: m[5].trim(),
    });
  }
  return segments;
}

function normalizeSpeaker(name: string): string {
  const trimmed = name.trim();
  if (/^speaker\d+$/i.test(trimmed)) return `sp_${trimmed.replace(/speaker/i, "").padStart(2, "0")}`;
  return `sp_${trimmed.replace(/\s+/g, "_")}`;
}

function deriveParticipants(segments: RawSegment[]): RawParticipant[] {
  const map = new Map<string, RawParticipant>();
  for (const seg of segments) {
    if (!map.has(seg.speaker_id)) {
      map.set(seg.speaker_id, {
        speaker_id: seg.speaker_id,
        display_name: seg.speaker_name ?? seg.speaker_id,
      });
    }
  }
  return [...map.values()];
}

async function loadMock(path: string): Promise<RawTranscript> {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const raw = readFileSync(resolve(process.cwd(), path), "utf8");
  return JSON.parse(raw) as RawTranscript;
}
