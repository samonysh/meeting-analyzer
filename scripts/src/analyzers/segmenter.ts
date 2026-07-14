import type { TranscriptSegment, Utterance, Sentiment, IntentTag, Entity } from "../schemas/meeting.js";
import { genSequentialId } from "../utils/id.js";

const GAP_THRESHOLD_S = 2.5;
const MAX_UTTERANCE_S = 60;

export function segmentToUtterances(segments: TranscriptSegment[]): Utterance[] {
  if (segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) => a.start_ts - b.start_ts);
  const utterances: Utterance[] = [];
  let bucket: TranscriptSegment[] = [sorted[0]];

  const flush = () => {
    if (bucket.length === 0) return;
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    const text = bucket.map((b) => b.text).join("").replace(/\s+/g, " ").trim();
    const utterance: Utterance = {
      utterance_id: genSequentialId("utt", utterances.length),
      speaker_id: first.speaker_id,
      speaker_name: first.speaker_name,
      start_ts: first.start_ts,
      end_ts: last.end_ts,
      duration: Math.max(1, last.end_ts - first.start_ts),
      text,
      segment_ids: bucket.map((b) => b.segment_id),
      sentence_count: countSentences(text),
      word_count: countWords(text),
      sentiment: detectSentiment(text),
      intent_tags: detectIntents(text, utterances.length),
      entities: extractEntities(text),
      keywords: extractKeywords(text),
      references_to: [],
    };
    utterances.push(utterance);
    bucket = [];
  };

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const gap = cur.start_ts - prev.end_ts;
    const sameSpeaker = cur.speaker_id === prev.speaker_id;
    const bucketSpan = cur.end_ts - bucket[0].start_ts;
    if (sameSpeaker && gap <= GAP_THRESHOLD_S && bucketSpan <= MAX_UTTERANCE_S) {
      bucket.push(cur);
    } else {
      flush();
      bucket = [cur];
    }
  }
  flush();
  return utterances;
}

function countSentences(text: string): number {
  const matches = text.match(/[。！？!?.]+/g);
  return matches ? matches.length : 1;
}

function countWords(text: string): number {
  const cjk = text.match(/[\u4e00-\u9fff]/g);
  const cjkCount = cjk ? cjk.length : 0;
  const words = text.match(/[a-zA-Z0-9]+/g);
  const wordCount = words ? words.length : 0;
  return cjkCount + wordCount;
}

const POSITIVE_WORDS = ["同意", "赞成", "支持", "好的", "没问题", "可以", "不错", "agree", "good", "great", "like"];
const NEGATIVE_WORDS = ["反对", "不行", "有问题", "担心", "风险", "不行", "不同意", "反对", "concern", "risk", "bad", "issue", "delay", "延期", "失败"];

export function detectSentiment(text: string): Sentiment {
  const lower = text.toLowerCase();
  let pos = 0;
  let neg = 0;
  for (const w of POSITIVE_WORDS) if (lower.includes(w.toLowerCase())) pos++;
  for (const w of NEGATIVE_WORDS) if (lower.includes(w.toLowerCase())) neg++;
  if (neg > pos) return "negative";
  if (pos > neg) return "positive";
  return "neutral";
}

const INTENT_PATTERNS: { tag: IntentTag; patterns: RegExp[] }[] = [
  { tag: "question", patterns: [/[?？]$/, /^(谁|什么|怎么|为什么|哪里|哪个|是否|能不能|可不可以|有没有|how|what|why|who|when|where|can|could)/i] },
  { tag: "decision", patterns: [/决定|确认|就这么|定了|敲定|approve|decide|agreed?/i] },
  { tag: "commitment", patterns: [/我来|我会|我去|我负责|我跟进|我将|will|I'll|I will|todo|待办/i] },
  { tag: "objection", patterns: [/但是|不过|可是|然而|反对|不同意|but|however|disagree/i] },
  { tag: "summary", patterns: [/总结|综上|所以|总之|in summary|to sum up|overall/i] },
  { tag: "agenda_setting", patterns: [/接下来|下面|议程|第一项|我们先|let's start|agenda/i] },
  { tag: "opening", patterns: [/大家好|欢迎|开始|开始会议|good morning|hello/i] },
];

export function detectIntents(text: string, index: number): IntentTag[] {
  const tags: IntentTag[] = [];
  for (const { tag, patterns } of INTENT_PATTERNS) {
    if (patterns.some((p) => p.test(text))) tags.push(tag);
  }
  if (index === 0 && tags.length === 0) tags.push("statement");
  if (tags.length === 0) tags.push("statement");
  return [...new Set(tags)];
}

export function extractEntities(text: string): Entity[] {
  const entities: Entity[] = [];
  const timeMatches = text.match(/\d{4}[-\/年]\d{1,2}[-\/月]\d{1,2}日?|\d{1,2}月\d{1,2}日|下周|本周|今天|明天|昨天/g);
  if (timeMatches) for (const t of timeMatches) entities.push({ type: "time", value: t });
  const numMatches = text.match(/\d+[%％]|\d+万|\d+亿|\d+\.\d+/g);
  if (numMatches) for (const n of numMatches) entities.push({ type: "number", value: n });
  const projMatches = text.match(/[A-Za-z][\w-]*模块|[A-Za-z][\w-]*项目|[A-Za-z][\w-]*系统/g);
  if (projMatches) for (const p of [...new Set(projMatches)]) entities.push({ type: "project", value: p });
  return entities;
}

const STOPWORDS = new Set([
  "的", "了", "是", "在", "我", "我们", "你", "你们", "他", "她", "它", "这个", "那个",
  "就是", "然后", "所以", "因为", "一个", "可以", "一下", "看看", "觉得", "现在", "什么", "怎么",
  "大家", "今天", "还有", "一下", "这个", "那个", "好的", "好的我们", "就是", "其实", "然后",
  "然后我们", "所以这个", "因为", "就是一个", "大家", "大家好", "现在", "一个", "主要", "主要还是",
  "主要就是", "比较", "比较保守", "还是", "还是没", "已经", "已经灰度", "已经到", "先过", "先过一下",
  "先看一下", "看一下", "需要", "需要明确", "明确", "问题", "情况", "情况大家", "原因", "原因这次",
]);

export function extractKeywords(text: string): string[] {
  const cjk = text.match(/[\u4e00-\u9fff]{3,8}/g) ?? [];
  const freq = new Map<string, number>();
  for (const w of cjk) {
    if (STOPWORDS.has(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 5)
    .map(([w]) => w);
}
