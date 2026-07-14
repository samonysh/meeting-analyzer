import type { Platform } from "../schemas/meeting.js";

export interface RawTranscript {
  platform: Platform;
  meetingId: string;
  meetingCode?: string;
  title: string;
  startTime?: string;
  endTime?: string;
  language: string;
  recordingUrl?: string;
  transcriptUrl?: string;
  segments: RawSegment[];
  participants: RawParticipant[];
}

export interface RawSegment {
  speaker_id: string;
  speaker_name?: string;
  start_ts: number;
  end_ts: number;
  text: string;
  confidence?: number;
}

export interface RawParticipant {
  speaker_id: string;
  display_name: string;
  role?: string;
}

export interface MeetingAdapter {
  readonly platform: Platform;
  matchLink(link: string): boolean;
  fetchTranscript(link: string, opts?: FetchOptions): Promise<RawTranscript>;
  fetchRecordingUrl?(link: string, opts?: FetchOptions): Promise<string | undefined>;
}

export interface FetchOptions {
  timeout?: number;
  useMock?: boolean;
  mockPath?: string;
}
