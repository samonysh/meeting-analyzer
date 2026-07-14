import type { Meeting, MeetingSummary, Utterance, Stage } from "../schemas/meeting.js";

export function buildSummary(meeting: Meeting): MeetingSummary {
  const { utterances, stages, key_points, decisions, action_items, participants, topics } = meeting;

  const tlDr = buildTlDr(meeting);
  const executiveSummary = buildExecutiveSummary(meeting);
  const sentimentOverall = computeOverallSentiment(utterances);
  const speakerRanking = participants
    .map((p) => p.speaker_id)
    .sort((a, b) => {
      const pa = participants.find((p) => p.speaker_id === a)!;
      const pb = participants.find((p) => p.speaker_id === b)!;
      return pb.speaking_time_total - pa.speaking_time_total;
    });
  const attentionScore = computeAttentionScore(utterances, stages);

  return {
    tl_dr: tlDr,
    executive_summary: executiveSummary,
    topic_summaries: topics.map((t) => ({
      topic_id: t.topic_id,
      summary: `主题「${t.label}」共涉及 ${t.utterance_ids.length} 次发言，跨 ${t.stage_ids.length} 个阶段，由 ${t.contributors.length} 位参会人讨论，累计 ${Math.floor(t.duration_total / 60)} 分钟。`,
    })),
    stage_summaries: stages.map((s) => ({
      stage_id: s.stage_id,
      summary: s.summary,
    })),
    top_key_points: key_points.slice(0, 8).map((k) => k.key_point_id),
    top_decisions: decisions.slice(0, 8).map((d) => d.decision_id),
    top_action_items: action_items.slice(0, 8).map((a) => a.action_id),
    sentiment_overall: sentimentOverall,
    speaker_ranking: speakerRanking,
    attention_score: attentionScore,
  };
}

function buildTlDr(meeting: Meeting): string {
  const { metadata, decisions, action_items, stages } = meeting;
  const parts: string[] = [];
  parts.push(`「${metadata.title}」`);
  parts.push(`共 ${stages.length} 个阶段`);
  if (decisions.length > 0) parts.push(`达成 ${decisions.length} 项决策`);
  if (action_items.length > 0) parts.push(`产生 ${action_items.length} 个待办`);
  if (decisions.length === 0 && action_items.length === 0) {
    parts.push("主要为信息同步与讨论，未形成明确决策");
  }
  return parts.join("，") + "。";
}

function buildExecutiveSummary(meeting: Meeting): string {
  const { stages, participants, decisions, action_items, key_points } = meeting;
  const lines: string[] = [];
  lines.push(`本次会议「${meeting.metadata.title}」于 ${meeting.metadata.actual_start ?? "未知时间"} 召开，共 ${participants.length} 位参会人。`);
  lines.push(`会议划分为 ${stages.length} 个阶段：${stages.map((s) => s.title).join("、")}。`);
  if (decisions.length > 0) {
    lines.push(`关键决策 ${decisions.length} 项，包括：${decisions.slice(0, 3).map((d) => `「${d.text.slice(0, 30)}」`).join("、")}。`);
  }
  if (action_items.length > 0) {
    lines.push(`产生待办 ${action_items.length} 项，主要涉及 ${[...new Set(action_items.map((a) => a.owner))].slice(0, 5).join("、")} 等成员。`);
  }
  if (key_points.length > 0) {
    lines.push(`提炼核心观点 ${key_points.length} 条，其中高重要性观点 ${key_points.filter((k) => k.importance_score >= 0.7).length} 条。`);
  }
  return lines.join("");
}

function computeOverallSentiment(utterances: Utterance[]): string {
  if (utterances.length === 0) return "neutral";
  const counts = { positive: 0, neutral: 0, negative: 0 };
  for (const u of utterances) counts[u.sentiment]++;
  if (counts.positive > counts.negative && counts.positive > counts.neutral) return "positive";
  if (counts.negative > counts.positive && counts.negative > counts.neutral) return "negative";
  return "neutral";
}

function computeAttentionScore(utterances: Utterance[], stages: Stage[]): number {
  if (stages.length <= 1) return 0.5;
  const stageDurations = stages.map((s) => s.end_ts - s.start_ts);
  const totalDuration = stageDurations.reduce((a, b) => a + b, 0) || 1;
  const maxStage = Math.max(...stageDurations);
  const concentration = maxStage / totalDuration;
  const balance = 1 - concentration;
  const crossTalk = utterances.filter((u, i) => i > 0 && u.speaker_id !== utterances[i - 1].speaker_id).length / Math.max(1, utterances.length);
  const score = balance * 0.6 + Math.min(1, crossTalk * 2) * 0.4;
  return Math.round(score * 100) / 100;
}
