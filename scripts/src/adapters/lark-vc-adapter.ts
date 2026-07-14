import { runCommand, runJsonCommand, commandExists } from "../utils/exec.js";
import type { MeetingAdapter, RawTranscript, FetchOptions, RawSegment, RawParticipant } from "./types.js";
import { parseMeetingLink } from "./link-parser.js";

interface LarkDetailResp {
  data?: {
    meeting_list?: Array<{
      meeting_id: string;
      topic?: string;
      start_time?: number;
      end_time?: number;
      note_id?: string;
      minute_token?: string;
    }>;
  };
  minute_token?: string;
  note_id?: string;
}

interface LarkMinutesTranscriptResp {
  data?: {
    transcript?: Array<{
      start_time?: number;
      end_time?: number;
      speaker?: string;
      user_id?: string;
      text?: string;
      content?: string;
    }>;
    text?: string;
    title?: string;
    duration?: number;
  };
}

interface LarkNoteDetailResp {
  data?: {
    note_display_type?: string;
    verbatim_doc_token?: string;
  };
  note_display_type?: string;
  verbatim_doc_token?: string;
}

export class LarkVcAdapter implements MeetingAdapter {
  readonly platform = "feishu" as const;

  matchLink(link: string): boolean {
    return parseMeetingLink(link).platform === "feishu";
  }

  async fetchTranscript(link: string, opts: FetchOptions = {}): Promise<RawTranscript> {
    if (opts.useMock) {
      return loadMock(opts.mockPath ?? "examples/sample-feishu.json");
    }

    const exists = await commandExists("lark-cli");
    if (!exists) {
      throw new Error(
        "未检测到 lark-cli 命令。请先安装并配置飞书 CLI，并执行 lark-cli auth login 完成授权。"
      );
    }

    const parsed = parseMeetingLink(link);
    const { meetingId, minuteToken, noteId } = await this.resolveIds(parsed, opts);

    const meta = await this.fetchMeetingMeta(meetingId, opts);
    const segments = await this.fetchTranscriptSegments({ meetingId, minuteToken, noteId }, opts);
    const recordingUrl = minuteToken ? `feishu://minutes/${minuteToken}` : undefined;
    const participants = deriveParticipants(segments);

    return {
      platform: this.platform,
      meetingId: meetingId ?? minuteToken ?? parsed.raw,
      title: meta?.topic ?? `飞书会议 ${meetingId ?? minuteToken ?? ""}`,
      startTime: meta?.start_time ? new Date(meta.start_time * 1000).toISOString() : undefined,
      endTime: meta?.end_time ? new Date(meta.end_time * 1000).toISOString() : undefined,
      language: "zh-CN",
      recordingUrl,
      segments,
      participants,
    };
  }

  async fetchRecordingUrl(link: string, opts: FetchOptions = {}): Promise<string | undefined> {
    const parsed = parseMeetingLink(link);
    const { minuteToken } = await this.resolveIds(parsed, opts);
    return minuteToken ? `feishu://minutes/${minuteToken}` : undefined;
  }

  private async resolveIds(
    parsed: ReturnType<typeof parseMeetingLink>,
    opts: FetchOptions
  ): Promise<{ meetingId?: string; minuteToken?: string; noteId?: string }> {
    if (parsed.meetingId || parsed.minuteToken || parsed.noteId) {
      return {
        meetingId: parsed.meetingId,
        minuteToken: parsed.minuteToken,
        noteId: parsed.noteId,
      };
    }
    const detail = await this.searchByRawLink(parsed.raw, opts);
    return {
      meetingId: detail?.meeting_id,
      minuteToken: detail?.minute_token,
      noteId: detail?.note_id,
    };
  }

  private async searchByRawLink(
    _raw: string,
    opts: FetchOptions
  ): Promise<{ meeting_id?: string; minute_token?: string; note_id?: string } | undefined> {
    try {
      const now = Date.now();
      const end = Math.floor(now / 1000);
      const start = Math.floor((now - 30 * 24 * 3600 * 1000) / 1000);
      const resp = await runJsonCommand<LarkDetailResp>(
        `lark-cli vc +search --start ${start} --end ${end} --page-size 50 --format json`,
        { timeout: opts.timeout }
      );
      return resp.data?.meeting_list?.[0];
    } catch {
      return undefined;
    }
  }

  private async fetchMeetingMeta(
    meetingId: string | undefined,
    opts: FetchOptions
  ): Promise<{ topic?: string; start_time?: number; end_time?: number } | undefined> {
    if (!meetingId) return undefined;
    try {
      const resp = await runJsonCommand<LarkDetailResp>(
        `lark-cli vc +detail --meeting-ids ${meetingId} --format json`,
        { timeout: opts.timeout }
      );
      return resp.data?.meeting_list?.[0];
    } catch {
      return undefined;
    }
  }

  private async fetchTranscriptSegments(
    ids: { meetingId?: string; minuteToken?: string; noteId?: string },
    opts: FetchOptions
  ): Promise<RawSegment[]> {
    if (ids.minuteToken) {
      const segs = await this.fetchMinutesTranscript(ids.minuteToken, opts);
      if (segs.length > 0) return segs;
    }
    if (ids.noteId) {
      const segs = await this.fetchNoteTranscript(ids.noteId, opts);
      if (segs.length > 0) return segs;
    }
    if (ids.meetingId) {
      const detail = await runJsonCommand<LarkDetailResp>(
        `lark-cli vc +detail --meeting-ids ${ids.meetingId} --format json`,
        { timeout: opts.timeout }
      );
      const mt = detail.data?.meeting_list?.[0]?.minute_token;
      const ni = detail.data?.meeting_list?.[0]?.note_id;
      if (mt) {
        const segs = await this.fetchMinutesTranscript(mt, opts);
        if (segs.length > 0) return segs;
      }
      if (ni) {
        const segs = await this.fetchNoteTranscript(ni, opts);
        if (segs.length > 0) return segs;
      }
    }
    throw new Error("无法从飞书会议获取逐字稿：未找到可用的妙记或纪要。请确认会议已开启录制/妙记。");
  }

  private async fetchMinutesTranscript(minuteToken: string, opts: FetchOptions): Promise<RawSegment[]> {
    try {
      const resp = await runJsonCommand<LarkMinutesTranscriptResp>(
        `lark-cli minutes +detail --minute-tokens ${minuteToken} --transcript --format json`,
        { timeout: opts.timeout }
      );
      const transcript = resp.data?.transcript ?? [];
      if (transcript.length > 0) {
        return transcript.map((t, i) => ({
          speaker_id: normalizeSpeaker(t.speaker ?? t.user_id ?? `Speaker${i + 1}`),
          speaker_name: t.speaker,
          start_ts: t.start_time ?? 0,
          end_ts: t.end_time ?? (t.start_time ?? 0) + 1,
          text: t.text ?? t.content ?? "",
        }));
      }
    } catch {
      // fall through
    }
    return [];
  }

  private async fetchNoteTranscript(noteId: string, opts: FetchOptions): Promise<RawSegment[]> {
    try {
      const detail = await runJsonCommand<LarkNoteDetailResp>(
        `lark-cli note +detail --note-id ${noteId} --format json`,
        { timeout: opts.timeout }
      );
      const docToken = detail.data?.verbatim_doc_token ?? detail.verbatim_doc_token;
      if (!docToken) return [];
      const result = await runCommand(
        `lark-cli docs +fetch --doc ${docToken} --doc-format markdown`,
        { timeout: opts.timeout }
      );
      if (result.code !== 0) return [];
      return parseLarkDocTranscript(result.stdout);
    } catch {
      return [];
    }
  }
}

export function parseLarkDocTranscript(markdown: string): RawSegment[] {
  const lines = markdown.split(/\r?\n/).filter((l) => l.trim());
  const segments: RawSegment[] = [];
  const tsRe = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(.+?)[:：]\s*(.*)/;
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
