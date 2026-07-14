import type { Meeting, MeetingMetadata } from "../schemas/meeting.js";
import { createEmptyMeeting } from "../schemas/meeting.js";
import type { RawTranscript } from "../adapters/types.js";
import { genSequentialId } from "../utils/id.js";
import { segmentToUtterances, detectIntents } from "./segmenter.js";
import { detectStages } from "./stage-detector.js";
import { extractTopics } from "./topic-extractor.js";
import {
  extractKeyPoints,
  extractDecisions,
  extractActionItems,
  extractOpenQuestions,
  detectInteractions,
} from "./extractors.js";
import { buildParticipantProfiles } from "./participant-profiler.js";
import { buildSummary } from "./summarizer.js";
import type { LlmClient } from "../llm/client.js";

export interface AnalyzeOptions {
  llm?: LlmClient;
}

export async function analyzeTranscript(
  raw: RawTranscript,
  options: AnalyzeOptions = {}
): Promise<Meeting> {
  const segments = raw.segments.map((s, i) => ({
    segment_id: genSequentialId("seg", i),
    speaker_id: s.speaker_id,
    speaker_name: s.speaker_name,
    start_ts: s.start_ts,
    end_ts: s.end_ts,
    text: s.text,
    confidence: s.confidence,
    language: raw.language,
  }));

  const metadata: MeetingMetadata = {
    meeting_id: raw.meetingId,
    meeting_code: raw.meetingCode,
    title: raw.title,
    scheduled_start: raw.startTime,
    actual_start: raw.startTime,
    end: raw.endTime,
    platform: raw.platform,
    language: raw.language,
    source_transcript_url: raw.transcriptUrl,
    recording_url: raw.recordingUrl,
  };

  const meeting = createEmptyMeeting(metadata);
  meeting.segments = segments;
  meeting.utterances = segmentToUtterances(segments);
  meeting.stages = detectStages(meeting.utterances);
  meeting.decisions = extractDecisions(meeting.utterances, meeting.stages);
  meeting.action_items = extractActionItems(meeting.utterances, meeting.stages);
  meeting.key_points = extractKeyPoints(meeting.utterances, meeting.stages);
  meeting.open_questions = extractOpenQuestions(meeting.utterances, meeting.stages);
  meeting.interactions = detectInteractions(meeting.utterances);
  meeting.topics = extractTopics(meeting.utterances, meeting.stages);
  meeting.participants = buildParticipantProfiles(
    meeting.utterances,
    meeting.decisions,
    meeting.action_items
  );

  linkStagesToChildren(meeting);
  meeting.summary = buildSummary(meeting);

  if (options.llm?.available) {
    await enhanceWithLlm(meeting, options.llm);
  }

  return meeting;
}

function linkStagesToChildren(meeting: Meeting): void {
  for (const stage of meeting.stages) {
    stage.key_points = meeting.key_points
      .filter((k) => k.stage_id === stage.stage_id)
      .map((k) => k.key_point_id);
    stage.decisions = meeting.decisions
      .filter((d) => d.stage_id === stage.stage_id)
      .map((d) => d.decision_id);
    stage.action_items = meeting.action_items
      .filter((a) => a.stage_id === stage.stage_id)
      .map((a) => a.action_id);
    stage.open_questions = meeting.open_questions
      .filter((q) => q.stage_id === stage.stage_id)
      .map((q) => q.question_id);
  }
}

async function enhanceWithLlm(meeting: Meeting, llm: LlmClient): Promise<void> {
  try {
    const transcriptText = meeting.utterances
      .map((u) => `[${u.speaker_name ?? u.speaker_id}] ${u.text}`)
      .join("\n")
      .slice(0, 8000);

    const systemPrompt =
      "你是会议分析专家。基于提供的会议逐字稿，生成更精准的总结。严格返回 JSON。";
    const prompt = `会议标题：${meeting.metadata.title}\n\n逐字稿片段：\n${transcriptText}\n\n请返回 JSON：{"tl_dr": "一句话总结", "executive_summary": "3-5句执行摘要", "sentiment_overall": "positive/neutral/negative"}`;

    const enhanced = await llm.completeJson<{
      tl_dr?: string;
      executive_summary?: string;
      sentiment_overall?: string;
    }>(prompt, systemPrompt);

    if (enhanced.tl_dr) meeting.summary.tl_dr = enhanced.tl_dr;
    if (enhanced.executive_summary) meeting.summary.executive_summary = enhanced.executive_summary;
    if (enhanced.sentiment_overall) meeting.summary.sentiment_overall = enhanced.sentiment_overall;
  } catch {
    // LLM enhancement is best-effort; keep rule-based results on failure
  }
}

export {
  segmentToUtterances,
  detectStages,
  extractTopics,
  extractKeyPoints,
  extractDecisions,
  extractActionItems,
  extractOpenQuestions,
  detectInteractions,
  buildParticipantProfiles,
  buildSummary,
};
