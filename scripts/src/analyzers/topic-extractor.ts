import type { Utterance, Stage, Topic } from "../schemas/meeting.js";
import { genSequentialId } from "../utils/id.js";

export function extractTopics(utterances: Utterance[], stages: Stage[], topN = 8): Topic[] {
  const keywordToUtts = new Map<string, { utts: string[]; stages: Set<string>; contributors: Set<string>; duration: number }>();

  for (const utt of utterances) {
    for (const kw of utt.keywords) {
      if (!keywordToUtts.has(kw)) {
        keywordToUtts.set(kw, { utts: [], stages: new Set(), contributors: new Set(), duration: 0 });
      }
      const entry = keywordToUtts.get(kw)!;
      entry.utts.push(utt.utterance_id);
      entry.contributors.add(utt.speaker_id);
      entry.duration += utt.duration;
    }
  }

  const stageOfUtterance = buildStageMap(utterances, stages);
  for (const utt of utterances) {
    const sid = stageOfUtterance.get(utt.utterance_id);
    if (!sid) continue;
    for (const kw of utt.keywords) {
      keywordToUtts.get(kw)?.stages.add(sid);
    }
  }

  const ranked = [...keywordToUtts.entries()]
    .map(([label, data]) => ({
      label,
      utts: data.utts,
      stages: data.stages,
      contributors: data.contributors,
      duration: data.duration,
    }))
    .sort((a, b) => b.utts.length - a.utts.length)
    .slice(0, topN);

  return ranked.map((r, i) => ({
    topic_id: genSequentialId("top", i),
    label: r.label,
    keywords: [r.label],
    stage_ids: [...r.stages],
    utterance_ids: [...new Set(r.utts)],
    duration_total: r.duration,
    contributors: [...r.contributors],
  }));
}

function buildStageMap(utterances: Utterance[], stages: Stage[]): Map<string, string> {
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
