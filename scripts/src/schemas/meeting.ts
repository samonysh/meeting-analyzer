export type Platform = "tencent_meeting" | "feishu" | "unknown";

export type StageType =
  | "opening"
  | "topic_discussion"
  | "decision"
  | "q_and_a"
  | "brainstorm"
  | "summary"
  | "closing";

export type Sentiment = "positive" | "neutral" | "negative";

export type IntentTag =
  | "opening"
  | "agenda_setting"
  | "question"
  | "answer"
  | "statement"
  | "decision"
  | "commitment"
  | "objection"
  | "supplement"
  | "summary"
  | "off_topic";

export type KeyPointType = "观点" | "数据" | "风险" | "假设" | "建议" | "事实";

export type InteractionType =
  | "question_answer"
  | "challenge"
  | "support"
  | "clarification"
  | "follow_up";

export type SnapshotSourceType =
  | "screen_share"
  | "camera"
  | "whiteboard"
  | "mixed";

export type CaptureStrategy =
  | "first_frame"
  | "midpoint"
  | "keyframe"
  | "slide_change"
  | "user_marked";

export interface Entity {
  type: string;
  value: string;
}

export interface TranscriptSegment {
  segment_id: string;
  speaker_id: string;
  speaker_name?: string;
  start_ts: number;
  end_ts: number;
  text: string;
  confidence?: number;
  language?: string;
}

export interface Utterance {
  utterance_id: string;
  speaker_id: string;
  speaker_name?: string;
  start_ts: number;
  end_ts: number;
  duration: number;
  text: string;
  segment_ids: string[];
  sentence_count: number;
  word_count: number;
  sentiment: Sentiment;
  intent_tags: IntentTag[];
  entities: Entity[];
  keywords: string[];
  references_to: string[];
}

export interface ParticipantProfile {
  speaker_id: string;
  display_name: string;
  role?: string;
  speaking_time_total: number;
  speaking_turns: number;
  avg_utterance_length: number;
  topic_coverage: string[];
  sentiment_distribution: Record<Sentiment, number>;
  question_count: number;
  answer_count: number;
  decisions_owned: string[];
  action_items_assigned: string[];
}

export interface KeyPoint {
  key_point_id: string;
  stage_id: string;
  text: string;
  type: KeyPointType;
  importance_score: number;
  supporting_utterances: string[];
  owner: string;
  related_entities: string[];
  snapshots: string[];
}

export interface Decision {
  decision_id: string;
  stage_id: string;
  text: string;
  proposed_by: string;
  approved_by: string[];
  dissent_by: string[];
  confidence: number;
  related_topics: string[];
  snapshots: string[];
}

export interface ActionItem {
  action_id: string;
  stage_id: string;
  description: string;
  owner: string;
  due_date?: string;
  priority: "low" | "medium" | "high";
  status: "open" | "in_progress" | "done";
  source_utterance_id: string;
  snapshots: string[];
}

export interface OpenQuestion {
  question_id: string;
  text: string;
  raised_by: string;
  stage_id: string;
  follow_up_owner?: string;
}

export interface Interaction {
  interaction_id: string;
  from_utterance: string;
  to_utterance: string;
  relation_type: InteractionType;
  resolved: boolean;
}

export interface Stage {
  stage_id: string;
  stage_type: StageType;
  title: string;
  start_ts: number;
  end_ts: number;
  utterance_range: { from: string; to: string };
  participants: string[];
  dominant_speaker?: string;
  key_points: string[];
  decisions: string[];
  action_items: string[];
  open_questions: string[];
  summary: string;
  sentiment_arc: number[];
  snapshots: string[];
}

export interface Topic {
  topic_id: string;
  label: string;
  keywords: string[];
  stage_ids: string[];
  utterance_ids: string[];
  duration_total: number;
  contributors: string[];
}

export interface Snapshot {
  snapshot_id: string;
  meeting_id: string;
  utterance_id?: string;
  key_point_id?: string;
  decision_id?: string;
  stage_id?: string;
  timestamp_ms: number;
  image_url: string;
  thumbnail_url?: string;
  width?: number;
  height?: number;
  source_type: SnapshotSourceType;
  capture_strategy: CaptureStrategy;
  ocr_text?: string;
  visual_tags?: string[];
  phash?: string;
  confidence?: number;
}

export interface MeetingMetadata {
  meeting_id: string;
  meeting_code?: string;
  title: string;
  agenda?: string;
  scheduled_start?: string;
  actual_start?: string;
  end?: string;
  platform: Platform;
  language: string;
  source_transcript_url?: string;
  recording_url?: string;
}

export interface MeetingSummary {
  tl_dr: string;
  executive_summary: string;
  topic_summaries: { topic_id: string; summary: string }[];
  stage_summaries: { stage_id: string; summary: string }[];
  top_key_points: string[];
  top_decisions: string[];
  top_action_items: string[];
  sentiment_overall: string;
  speaker_ranking: string[];
  attention_score: number;
}

export interface Meeting {
  metadata: MeetingMetadata;
  participants: ParticipantProfile[];
  segments: TranscriptSegment[];
  utterances: Utterance[];
  stages: Stage[];
  topics: Topic[];
  key_points: KeyPoint[];
  decisions: Decision[];
  action_items: ActionItem[];
  open_questions: OpenQuestion[];
  interactions: Interaction[];
  snapshots: Snapshot[];
  summary: MeetingSummary;
}

export function createEmptyMeeting(metadata: MeetingMetadata): Meeting {
  return {
    metadata,
    participants: [],
    segments: [],
    utterances: [],
    stages: [],
    topics: [],
    key_points: [],
    decisions: [],
    action_items: [],
    open_questions: [],
    interactions: [],
    snapshots: [],
    summary: {
      tl_dr: "",
      executive_summary: "",
      topic_summaries: [],
      stage_summaries: [],
      top_key_points: [],
      top_decisions: [],
      top_action_items: [],
      sentiment_overall: "neutral",
      speaker_ranking: [],
      attention_score: 0,
    },
  };
}
