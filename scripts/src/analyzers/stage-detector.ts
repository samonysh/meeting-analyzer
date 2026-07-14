import type { Utterance, Stage, StageType } from "../schemas/meeting.js";
import { genSequentialId } from "../utils/id.js";
import { detectSentiment } from "./segmenter.js";

const STAGE_GAP_S = 30;
const MIN_STAGE_UTTERANCES = 3;

export function detectStages(utterances: Utterance[]): Stage[] {
  if (utterances.length === 0) return [];

  const boundaries = detectBoundaries(utterances);
  const ranges = boundariesToRanges(boundaries, utterances.length);

  return ranges.map((range, i) => buildStage(utterances, range, i));
}

function detectBoundaries(utterances: Utterance[]): number[] {
  const boundaries: number[] = [0];
  for (let i = 1; i < utterances.length; i++) {
    const prev = utterances[i - 1];
    const cur = utterances[i];
    const gap = cur.start_ts - prev.end_ts;
    const tags = cur.intent_tags;
    if (gap >= STAGE_GAP_S) {
      boundaries.push(i);
      continue;
    }
    if (tags.includes("agenda_setting") && i - boundaries[boundaries.length - 1] >= MIN_STAGE_UTTERANCES) {
      boundaries.push(i);
      continue;
    }
    if (tags.includes("summary") && i - boundaries[boundaries.length - 1] >= MIN_STAGE_UTTERANCES) {
      boundaries.push(i);
      continue;
    }
  }
  if (boundaries[boundaries.length - 1] !== utterances.length) {
    boundaries.push(utterances.length);
  }
  return boundaries;
}

function boundariesToRanges(boundaries: number[], total: number): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    ranges.push({ start: boundaries[i], end: boundaries[i + 1] - 1 });
  }
  return ranges;
}

function buildStage(utterances: Utterance[], range: { start: number; end: number }, index: number): Stage {
  const slice = utterances.slice(range.start, range.end + 1);
  const first = slice[0];
  const last = slice[slice.length - 1];
  const stageType = inferStageType(slice, index, utterances.length);
  const title = inferTitle(slice, stageType, index);
  const participants = [...new Set(slice.map((u) => u.speaker_id))];
  const dominantSpeaker = mostFrequent(slice.map((u) => u.speaker_id));
  const sentimentArc = computeSentimentArc(slice);

  return {
    stage_id: genSequentialId("stg", index),
    stage_type: stageType,
    title,
    start_ts: first.start_ts,
    end_ts: last.end_ts,
    utterance_range: { from: first.utterance_id, to: last.utterance_id },
    participants,
    dominant_speaker: dominantSpeaker,
    key_points: [],
    decisions: [],
    action_items: [],
    open_questions: [],
    summary: summarizeStage(slice, title),
    sentiment_arc: sentimentArc,
    snapshots: [],
  };
}

function inferStageType(slice: Utterance[], index: number, total: number): StageType {
  if (index === 0) {
    if (slice.some((u) => u.intent_tags.includes("opening"))) return "opening";
    return "topic_discussion";
  }
  if (index === total - 1 || slice.every((u) => u.intent_tags.includes("summary"))) {
    return "summary";
  }
  if (slice.some((u) => u.intent_tags.includes("question") || u.intent_tags.includes("answer"))) {
    const qCount = slice.filter((u) => u.intent_tags.includes("question")).length;
    if (qCount >= slice.length * 0.4) return "q_and_a";
  }
  if (slice.some((u) => u.intent_tags.includes("decision"))) return "decision";
  return "topic_discussion";
}

function inferTitle(slice: Utterance[], type: StageType, index: number): string {
  const typeLabel: Record<StageType, string> = {
    opening: "开场与议程",
    topic_discussion: `议题 ${index}`,
    decision: "决策讨论",
    q_and_a: "问答交流",
    brainstorm: "头脑风暴",
    summary: "总结收尾",
    closing: "会议结束",
  };
  const lead = slice[0]?.text ?? "";
  const leadShort = lead.length > 16 ? lead.slice(0, 16) + "…" : lead;
  return `${typeLabel[type]}：${leadShort}`;
}

function mostFrequent(arr: string[]): string | undefined {
  if (arr.length === 0) return undefined;
  const freq = new Map<string, number>();
  for (const v of arr) freq.set(v, (freq.get(v) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

function computeSentimentArc(slice: Utterance[]): number[] {
  const step = Math.max(1, Math.floor(slice.length / 5));
  const arc: number[] = [];
  for (let i = 0; i < slice.length; i += step) {
    const chunk = slice.slice(i, i + step);
    const score = chunk.reduce((acc, u) => acc + sentimentScore(u.text), 0) / chunk.length;
    arc.push(Math.round(score * 100) / 100);
  }
  return arc;
}

function sentimentScore(text: string): number {
  const s = detectSentiment(text);
  return s === "positive" ? 0.5 : s === "negative" ? -0.5 : 0;
}

function summarizeStage(slice: Utterance[], title: string): string {
  const speakerCount = new Set(slice.map((u) => u.speaker_id)).size;
  const duration = slice[slice.length - 1].end_ts - slice[0].start_ts;
  const topKw = [...new Set(slice.flatMap((u) => u.keywords))].slice(0, 5);
  const min = Math.floor(duration / 60);
  return `本阶段为「${title}」，共 ${slice.length} 次发言、${speakerCount} 位参与者、约 ${min} 分钟。关键词：${topKw.join("、") || "无"}。`;
}
