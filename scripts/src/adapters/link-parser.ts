import type { Platform } from "../schemas/meeting.js";

export interface ParsedLink {
  platform: Platform;
  raw: string;
  meetingId?: string;
  meetingCode?: string;
  minuteToken?: string;
  noteId?: string;
}

const TENCENT_PATTERNS = [
  /meeting\.tencent\.com[\/\?][^\s]*/i,
  /(?:https?:\/\/)?(?:[\w-]+\.)?wemeet\.qq\.com[\/\?][^\s]*/i,
];

const FEISHU_PATTERNS = [
  /https?:\/\/[\w.-]+\.feishu\.cn\/(?:minutes|meetings|vc)[\/\?][^\s]*/i,
  /https?:\/\/[\w.-]+\.larksuite\.com\/(?:minutes|meetings|vc)[\/\?][^\s]*/i,
  /https?:\/\/[\w.-]+\.feishu\.cn\/(?:docx|docs|base)\/[\w-]+/i,
];

export function parseMeetingLink(link: string): ParsedLink {
  const trimmed = link.trim();

  for (const re of TENCENT_PATTERNS) {
    if (re.test(trimmed)) {
      const codeMatch = trimmed.match(/meeting(?:\.tencent\.com)?[\/\?\#=]*([\w-]+)/i);
      const idMatch = trimmed.match(/[?&]meeting_id=([\w-]+)/i);
      return {
        platform: "tencent_meeting",
        raw: trimmed,
        meetingId: idMatch?.[1],
        meetingCode: codeMatch?.[1],
      };
    }
  }

  for (const re of FEISHU_PATTERNS) {
    if (re.test(trimmed)) {
      const minuteMatch = trimmed.match(/minutes\/([\w-]+)/i);
      const meetingMatch = trimmed.match(/meetings\/([\w-]+)/i);
      const vcMatch = trimmed.match(/vc=([\w-]+)/i);
      return {
        platform: "feishu",
        raw: trimmed,
        meetingId: meetingMatch?.[1],
        minuteToken: minuteMatch?.[1],
        noteId: vcMatch?.[1],
      };
    }
  }

  if (/^\d{9,12}$/.test(trimmed)) {
    return {
      platform: "tencent_meeting",
      raw: trimmed,
      meetingCode: trimmed,
    };
  }

  if (/^m(t)?c?n[\w-]+$/i.test(trimmed)) {
    return {
      platform: "feishu",
      raw: trimmed,
      minuteToken: trimmed,
    };
  }

  return { platform: "unknown", raw: trimmed };
}

export function extractMeetingCode(link: string): string | undefined {
  const parsed = parseMeetingLink(link);
  return parsed.meetingCode ?? parsed.meetingId;
}
