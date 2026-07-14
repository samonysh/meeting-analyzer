import type {
  Utterance, Stage, KeyPoint, Decision, ActionItem, OpenQuestion, Interaction,
  KeyPointType,
} from "../schemas/meeting.js";
import { genSequentialId } from "../utils/id.js";

const DECISION_PATTERNS = [
  /决定[：:为]?\s*(.{6,})/,
  /就这么定了[，。]?/,
  /敲定[：:为]?\s*(.{4,})/,
  /定下来[：:为]?\s*(.{4,})/,
  /approved?\s+(.{4,})/i,
  /we\s+(?:will|decide|agree)[^.!?]{4,}/i,
];

const ACTION_PATTERNS = [
  { re: /(负责|跟进|推进|落实|完成|处理)\s*(.{3,})/, ownerGroup: null },
  { re: /(我来|我去|我会|我负责|我跟进)[^。！！!?.]{2,}/, ownerGroup: 0 },
  { re: /(需要|要求|请)\s*([^，。！!?]{2,})\s*(负责|跟进|完成|做|处理)/, ownerGroup: 1 },
];

const QUESTION_PATTERNS = [
  /谁\s*(负责|来|去)/,
  /怎么.*\?？$/,
  /是否/,
  /能不能/,
  /有没有.*方案/,
];

export function extractKeyPoints(utterances: Utterance[], stages: Stage[]): KeyPoint[] {
  const keyPoints: KeyPoint[] = [];
  const stageOf = buildUtteranceStageMap(utterances, stages);

  for (const utt of utterances) {
    const score = scoreImportance(utt);
    if (score < 0.5) continue;
    const stageId = stageOf.get(utt.utterance_id) ?? stages[0]?.stage_id ?? "stg_001";
    keyPoints.push({
      key_point_id: genSequentialId("kp", keyPoints.length),
      stage_id: stageId,
      text: utt.text.length > 120 ? utt.text.slice(0, 120) + "…" : utt.text,
      type: inferKeyPointType(utt),
      importance_score: Math.round(score * 100) / 100,
      supporting_utterances: [utt.utterance_id],
      owner: utt.speaker_id,
      related_entities: utt.entities.map((e) => e.value),
      snapshots: [],
    });
  }
  return keyPoints
    .sort((a, b) => b.importance_score - a.importance_score)
    .slice(0, Math.min(30, keyPoints.length));
}

function scoreImportance(utt: Utterance): number {
  let score = 0;
  if (utt.intent_tags.includes("decision")) score += 0.4;
  if (utt.intent_tags.includes("commitment")) score += 0.3;
  if (utt.intent_tags.includes("question")) score += 0.2;
  if (utt.intent_tags.includes("objection")) score += 0.2;
  if (utt.entities.length > 0) score += 0.15;
  if (utt.word_count > 30) score += 0.15;
  if (/\d+[%％]|\d+万|\d+亿/.test(utt.text)) score += 0.2;
  if (utt.intent_tags.includes("summary")) score += 0.25;
  return Math.min(1, score);
}

function inferKeyPointType(utt: Utterance): KeyPointType {
  if (/(风险|问题|延期|失败|担心|concern|risk)/i.test(utt.text)) return "风险";
  if (/\d+[%％]|\d+万|\d+亿|\d+\.\d+/.test(utt.text)) return "数据";
  if (/(建议|应该|建议|recommend|should)/i.test(utt.text)) return "建议";
  if (/(假设|如果|假设|assume|if)/i.test(utt.text)) return "假设";
  if (/(决定|确认|同意|定|approve)/i.test(utt.text)) return "事实";
  return "观点";
}

export function extractDecisions(utterances: Utterance[], stages: Stage[]): Decision[] {
  const decisions: Decision[] = [];
  const stageOf = buildUtteranceStageMap(utterances, stages);
  for (const utt of utterances) {
    for (const re of DECISION_PATTERNS) {
      const m = utt.text.match(re);
      if (m) {
        const stageId = stageOf.get(utt.utterance_id) ?? stages[0]?.stage_id ?? "stg_001";
        decisions.push({
          decision_id: genSequentialId("dec", decisions.length),
          stage_id: stageId,
          text: m[1] ? m[1].trim() : utt.text.slice(0, 120),
          proposed_by: utt.speaker_id,
          approved_by: [utt.speaker_id],
          dissent_by: [],
          confidence: 0.75,
          related_topics: [],
          snapshots: [],
        });
        break;
      }
    }
  }
  return dedupeDecisions(decisions);
}

function dedupeDecisions(decisions: Decision[]): Decision[] {
  const seen = new Set<string>();
  return decisions.filter((d) => {
    const key = d.text.slice(0, 20);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function extractActionItems(utterances: Utterance[], stages: Stage[]): ActionItem[] {
  const actions: ActionItem[] = [];
  const stageOf = buildUtteranceStageMap(utterances, stages);
  for (const utt of utterances) {
    for (const { re, ownerGroup } of ACTION_PATTERNS) {
      const m = utt.text.match(re);
      if (m) {
        const stageId = stageOf.get(utt.utterance_id) ?? stages[0]?.stage_id ?? "stg_001";
        const desc = m[0].trim().slice(0, 100);
        const dueDate = extractDueDate(utt.text);
        actions.push({
          action_id: genSequentialId("act", actions.length),
          stage_id: stageId,
          description: desc,
          owner: ownerGroup !== null ? utt.speaker_id : utt.speaker_id,
          due_date: dueDate,
          priority: inferPriority(utt.text),
          status: "open",
          source_utterance_id: utt.utterance_id,
          snapshots: [],
        });
        break;
      }
    }
  }
  return dedupeActions(actions);
}

function dedupeActions(actions: ActionItem[]): ActionItem[] {
  const seen = new Set<string>();
  return actions.filter((a) => {
    const key = a.description.slice(0, 20);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function extractDueDate(text: string): string | undefined {
  const m = text.match(/(\d{4}[-\/年]\d{1,2}[-\/月]\d{1,2}日?|\d{1,2}月\d{1,2}日|下周[一二三四五六日天]|本周[一二三四五六日天]?|今天|明天|后天)/);
  return m?.[0];
}

function inferPriority(text: string): "low" | "medium" | "high" {
  if (/(紧急|立即|马上|今天|asap|critical)/i.test(text)) return "high";
  if (/(本周|下周|尽快|重要)/i.test(text)) return "medium";
  return "low";
}

export function extractOpenQuestions(utterances: Utterance[], stages: Stage[]): OpenQuestion[] {
  const questions: OpenQuestion[] = [];
  const stageOf = buildUtteranceStageMap(utterances, stages);
  const decided = new Set(
    utterances.filter((u) => u.intent_tags.includes("decision")).map((u) => u.utterance_id)
  );
  for (const utt of utterances) {
    if (!utt.intent_tags.includes("question")) continue;
    if (QUESTION_PATTERNS.some((re) => re.test(utt.text))) {
      const stageId = stageOf.get(utt.utterance_id) ?? stages[0]?.stage_id ?? "stg_001";
      questions.push({
        question_id: genSequentialId("q", questions.length),
        text: utt.text.slice(0, 120),
        raised_by: utt.speaker_id,
        stage_id: stageId,
        follow_up_owner: undefined,
      });
    }
  }
  return questions.slice(0, 20);
}

export function detectInteractions(utterances: Utterance[]): Interaction[] {
  const interactions: Interaction[] = [];
  for (let i = 1; i < utterances.length; i++) {
    const prev = utterances[i - 1];
    const cur = utterances[i];
    if (cur.speaker_id === prev.speaker_id) continue;
    if (cur.intent_tags.includes("answer") && prev.intent_tags.includes("question")) {
      interactions.push({
        interaction_id: genSequentialId("int", interactions.length),
        from_utterance: prev.utterance_id,
        to_utterance: cur.utterance_id,
        relation_type: "question_answer",
        resolved: true,
      });
    } else if (cur.intent_tags.includes("objection")) {
      interactions.push({
        interaction_id: genSequentialId("int", interactions.length),
        from_utterance: prev.utterance_id,
        to_utterance: cur.utterance_id,
        relation_type: "challenge",
        resolved: false,
      });
    } else if (cur.intent_tags.includes("question")) {
      interactions.push({
        interaction_id: genSequentialId("int", interactions.length),
        from_utterance: prev.utterance_id,
        to_utterance: cur.utterance_id,
        relation_type: "follow_up",
        resolved: false,
      });
    }
  }
  return interactions;
}

function buildUtteranceStageMap(utterances: Utterance[], stages: Stage[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const stage of stages) {
    let inStage = false;
    for (const utt of utterances) {
      if (utt.utterance_id === stage.utterance_range.from) inStage = true;
      if (inStage) map.set(utt.utterance_id, stage.stage_id);
      if (utt.utterance_id === stage.utterance_range.to) inStage = false;
    }
  }
  return map;
}
