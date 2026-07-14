import type { Utterance, ParticipantProfile, Sentiment, Decision, ActionItem } from "../schemas/meeting.js";
import { genSequentialId } from "../utils/id.js";

export function buildParticipantProfiles(
  utterances: Utterance[],
  decisions: Decision[],
  actionItems: ActionItem[]
): ParticipantProfile[] {
  const bySpeaker = new Map<string, Utterance[]>();
  for (const utt of utterances) {
    if (!bySpeaker.has(utt.speaker_id)) bySpeaker.set(utt.speaker_id, []);
    bySpeaker.get(utt.speaker_id)!.push(utt);
  }

  const profiles: ParticipantProfile[] = [];
  for (const [speakerId, utts] of bySpeaker) {
    const sentimentDist: Record<Sentiment, number> = { positive: 0, neutral: 0, negative: 0 };
    for (const u of utts) sentimentDist[u.sentiment]++;
    const total = utts.length || 1;
    const normalized: Record<Sentiment, number> = {
      positive: Math.round((sentimentDist.positive / total) * 100) / 100,
      neutral: Math.round((sentimentDist.neutral / total) * 100) / 100,
      negative: Math.round((sentimentDist.negative / total) * 100) / 100,
    };

    const questionCount = utts.filter((u) => u.intent_tags.includes("question")).length;
    const answerCount = utts.filter((u) => u.intent_tags.includes("answer")).length;
    const decisionsOwned = decisions.filter((d) => d.proposed_by === speakerId).map((d) => d.decision_id);
    const actionsAssigned = actionItems.filter((a) => a.owner === speakerId).map((a) => a.action_id);

    profiles.push({
      speaker_id: speakerId,
      display_name: utts[0].speaker_name ?? speakerId,
      role: inferRole(utts, questionCount, decisionsOwned.length, utts.length),
      speaking_time_total: utts.reduce((acc, u) => acc + u.duration, 0),
      speaking_turns: utts.length,
      avg_utterance_length: Math.round(utts.reduce((a, u) => a + u.duration, 0) / total),
      topic_coverage: [...new Set(utts.flatMap((u) => u.keywords))].slice(0, 8),
      sentiment_distribution: normalized,
      question_count: questionCount,
      answer_count: answerCount,
      decisions_owned: decisionsOwned,
      action_items_assigned: actionsAssigned,
    });
  }

  return profiles.sort((a, b) => b.speaking_time_total - a.speaking_time_total);
}

function inferRole(utts: Utterance[], qCount: number, decCount: number, total: number): string {
  if (decCount >= 2) return "决策者";
  if (qCount >= total * 0.3) return "提问者";
  if (utts[0]?.intent_tags.includes("opening")) return "主持人";
  if (utts.length / Math.max(1, total) > 0.3) return "主讲人";
  return "参与者";
}
