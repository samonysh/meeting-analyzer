import type { Meeting, Snapshot } from "../../schemas/meeting.js";
import { formatTimestamp, formatDuration } from "../../utils/time.js";

export interface MarkdownExportOptions {
  drawioImagePath?: string;
  drawioFileRelPath?: string;
  imageRelBase?: string;
}

export function exportMarkdown(meeting: Meeting, options: MarkdownExportOptions = {}): string {
  const lines: string[] = [];
  const snapById = new Map(meeting.snapshots.map((s) => [s.snapshot_id, s]));

  lines.push(`# ${meeting.metadata.title}`, "");
  lines.push(buildMetaTable(meeting), "");
  lines.push("## 一句话概要", "");
  lines.push(`> ${meeting.summary.tl_dr}`, "");
  lines.push("## 执行摘要", "");
  lines.push(meeting.summary.executive_summary, "");

  if (options.drawioImagePath) {
    lines.push("## 会议概要图", "");
    lines.push(`![会议概要图](${options.drawioImagePath})`, "");
    if (options.drawioFileRelPath) {
      lines.push(`> 可编辑源文件：[${options.drawioFileRelPath}](${options.drawioFileRelPath})`, "");
    }
  }

  const stageSnaps = meeting.snapshots.filter((s) => s.stage_id);
  if (stageSnaps.length > 0) {
    lines.push("## 关键截图", "");
    for (const snap of stageSnaps.slice(0, 6)) {
      const rel = options.imageRelBase ? `${options.imageRelBase}/${basename(snap.image_url)}` : snap.image_url;
      lines.push(`**[${formatTimestamp(snap.timestamp_ms)}]**`);
      lines.push(`![${snap.snapshot_id}](${rel})`, "");
    }
  }

  lines.push("## 参会人", "");
  lines.push(buildParticipantsTable(meeting), "");

  lines.push("## 阶段详情", "");
  for (let i = 0; i < meeting.stages.length; i++) {
    const stage = meeting.stages[i];
    lines.push(`### ${i + 1}. ${stage.title}`, "");
    lines.push(`- **类型**：${stageLabel(stage.stage_type)}`);
    lines.push(`- **时长**：${formatDuration(stage.end_ts - stage.start_ts)}`);
    lines.push(`- **摘要**：${stage.summary}`, "");

    const kps = meeting.key_points.filter((k) => k.stage_id === stage.stage_id);
    if (kps.length > 0) {
      lines.push("**关键观点：**");
      for (const kp of kps) lines.push(`- ★ [${kp.importance_score}] ${kp.text} _(${kp.type})_`);
      lines.push("");
    }

    const decs = meeting.decisions.filter((d) => d.stage_id === stage.stage_id);
    if (decs.length > 0) {
      lines.push("**决策：**");
      for (const dec of decs) {
        const owner = nameOf(meeting, dec.proposed_by);
        lines.push(`- ✓ ${dec.text} _(由 ${owner} 提出)_`);
      }
      lines.push("");
    }

    const acts = meeting.action_items.filter((a) => a.stage_id === stage.stage_id);
    if (acts.length > 0) {
      lines.push("**待办：**");
      for (const act of acts) {
        const owner = nameOf(meeting, act.owner);
        const due = act.due_date ? ` 截止 ${act.due_date}` : "";
        lines.push(`- ▶ [${act.priority}] ${act.description} → @${owner}${due}`);
      }
      lines.push("");
    }
  }

  if (meeting.decisions.length > 0) {
    lines.push("## 全部决策汇总", "");
    for (const dec of meeting.decisions) {
      lines.push(`- ✓ ${dec.text} _(提出人 ${nameOf(meeting, dec.proposed_by)})_`);
    }
    lines.push("");
  }

  if (meeting.action_items.length > 0) {
    lines.push("## 全部待办汇总", "");
    lines.push("| 待办 | 负责人 | 优先级 | 截止 |", "|---|---|---|---|");
    for (const act of meeting.action_items) {
      lines.push(`| ${act.description} | ${nameOf(meeting, act.owner)} | ${act.priority} | ${act.due_date ?? "-"} |`);
    }
    lines.push("");
  }

  if (meeting.open_questions.length > 0) {
    lines.push("## 未决问题", "");
    for (const q of meeting.open_questions) {
      lines.push(`- ❓ ${q.text} _(由 ${nameOf(meeting, q.raised_by)} 提出)_`);
    }
    lines.push("");
  }

  if (meeting.topics.length > 0) {
    lines.push("## 主题分布", "");
    for (const t of meeting.topics) {
      lines.push(`- **${t.label}**：${t.utterance_ids.length} 次发言，跨 ${t.stage_ids.length} 阶段，${Math.floor(t.duration_total / 60)} 分钟`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

function buildMetaTable(meeting: Meeting): string {
  const rows: string[] = ["| 项 | 值 |", "|---|---|"];
  rows.push(`| 平台 | ${meeting.metadata.platform} |`);
  if (meeting.metadata.meeting_code) rows.push(`| 会议号 | ${meeting.metadata.meeting_code} |`);
  if (meeting.metadata.actual_start) rows.push(`| 开始时间 | ${meeting.metadata.actual_start.slice(0, 19).replace("T", " ")} |`);
  if (meeting.metadata.end) rows.push(`| 结束时间 | ${meeting.metadata.end.slice(0, 19).replace("T", " ")} |`);
  rows.push(`| 参会人数 | ${meeting.participants.length} |`);
  rows.push(`| 阶段数 | ${meeting.stages.length} |`);
  rows.push(`| 决策数 | ${meeting.decisions.length} |`);
  rows.push(`| 待办数 | ${meeting.action_items.length} |`);
  rows.push(`| 整体氛围 | ${meeting.summary.sentiment_overall} |`);
  rows.push(`| 注意力集中度 | ${meeting.summary.attention_score} |`);
  return rows.join("\n");
}

function buildParticipantsTable(meeting: Meeting): string {
  const rows: string[] = ["| 姓名 | 角色 | 发言时长 | 发言轮次 | 提问 | 决策发起 | 待办承接 |", "|---|---|---|---|---|---|---|"];
  for (const p of meeting.participants) {
    rows.push(`| ${p.display_name} | ${p.role ?? "-"} | ${formatDuration(p.speaking_time_total)} | ${p.speaking_turns} | ${p.question_count} | ${p.decisions_owned.length} | ${p.action_items_assigned.length} |`);
  }
  return rows.join("\n");
}

function stageLabel(type: string): string {
  const map: Record<string, string> = {
    opening: "开场",
    topic_discussion: "议题讨论",
    decision: "决策讨论",
    q_and_a: "问答交流",
    brainstorm: "头脑风暴",
    summary: "总结",
    closing: "结束",
  };
  return map[type] ?? type;
}

function nameOf(meeting: Meeting, speakerId: string): string {
  return meeting.participants.find((p) => p.speaker_id === speakerId)?.display_name ?? speakerId;
}

function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? path;
}
