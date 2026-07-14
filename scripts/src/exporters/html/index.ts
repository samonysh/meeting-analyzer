import type { Meeting } from "../../schemas/meeting.js";
import { formatTimestamp, formatDuration } from "../../utils/time.js";

export interface HtmlExportOptions {
  drawioImagePath?: string;
  drawioEmbedSvg?: string;
  imageRelBase?: string;
  inlineImages?: boolean;
}

export function exportHtml(meeting: Meeting, options: HtmlExportOptions = {}): string {
  const css = buildCss();
  const body = buildBody(meeting, options);
  return `<!DOCTYPE html>
<html lang="${meeting.metadata.language ?? "zh-CN"}">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${escapeHtml(meeting.metadata.title)} - 会议分析报告</title>
<style>${css}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function buildBody(meeting: Meeting, options: HtmlExportOptions): string {
  const parts: string[] = [];
  parts.push(buildHeader(meeting));
  parts.push(buildSummarySection(meeting));
  if (options.drawioEmbedSvg) {
    parts.push(`<section class="block"><h2>会议概要图</h2><div class="diagram-wrap">${options.drawioEmbedSvg}</div></section>`);
  } else if (options.drawioImagePath) {
    parts.push(`<section class="block"><h2>会议概要图</h2><img class="diagram" src="${escapeAttr(options.drawioImagePath)}" alt="会议概要图"/></section>`);
  }
  parts.push(buildSnapshotSection(meeting, options));
  parts.push(buildParticipantsSection(meeting));
  parts.push(buildStagesSection(meeting));
  parts.push(buildDecisionsSection(meeting));
  parts.push(buildActionItemsSection(meeting));
  parts.push(buildOpenQuestionsSection(meeting));
  parts.push(buildTopicsSection(meeting));
  parts.push(buildFooter());
  return parts.join("\n");
}

function buildHeader(meeting: Meeting): string {
  const meta: string[] = [];
  meta.push(`<span class="tag tag-${meeting.metadata.platform}">${platformLabel(meeting.metadata.platform)}</span>`);
  if (meeting.metadata.meeting_code) meta.push(`<span class="kv">会议号 ${escapeHtml(meeting.metadata.meeting_code)}</span>`);
  if (meeting.metadata.actual_start) meta.push(`<span class="kv">${escapeHtml(meeting.metadata.actual_start.slice(0, 16).replace("T", " "))}</span>`);
  meta.push(`<span class="kv">参会人 ${meeting.participants.length}</span>`);
  meta.push(`<span class="kv">阶段 ${meeting.stages.length}</span>`);
  return `<header class="hero">
    <h1>${escapeHtml(meeting.metadata.title)}</h1>
    <div class="meta">${meta.join("")}</div>
    <div class="badges">
      <span class="badge">决策 ${meeting.decisions.length}</span>
      <span class="badge">待办 ${meeting.action_items.length}</span>
      <span class="badge">关键观点 ${meeting.key_points.length}</span>
      <span class="badge badge-${meeting.summary.sentiment_overall}">氛围 ${sentimentLabel(meeting.summary.sentiment_overall)}</span>
    </div>
  </header>`;
}

function buildSummarySection(meeting: Meeting): string {
  return `<section class="block summary">
    <h2>会议概要</h2>
    <p class="tldr">${escapeHtml(meeting.summary.tl_dr)}</p>
    <p class="exec-summary">${escapeHtml(meeting.summary.executive_summary)}</p>
  </section>`;
}

function buildSnapshotSection(meeting: Meeting, options: HtmlExportOptions): string {
  const snaps = meeting.snapshots.filter((s) => s.stage_id).slice(0, 6);
  if (snaps.length === 0) return "";
  const cards = snaps.map((s) => {
    const src = options.imageRelBase ? `${options.imageRelBase}/${basename(s.image_url)}` : s.image_url;
    return `<figure class="snap-card">
      <img src="${escapeAttr(src)}" alt="${escapeAttr(s.snapshot_id)}" loading="lazy"/>
      <figcaption><span class="ts">${formatTimestamp(s.timestamp_ms)}</span></figcaption>
    </figure>`;
  }).join("");
  return `<section class="block"><h2>关键截图</h2><div class="snap-grid">${cards}</div></section>`;
}

function buildParticipantsSection(meeting: Meeting): string {
  const rows = meeting.participants.map((p) => `<tr>
    <td>${escapeHtml(p.display_name)}</td>
    <td>${escapeHtml(p.role ?? "-")}</td>
    <td>${formatDuration(p.speaking_time_total)}</td>
    <td>${p.speaking_turns}</td>
    <td>${p.question_count}</td>
    <td>${p.decisions_owned.length}</td>
    <td>${p.action_items_assigned.length}</td>
  </tr>`).join("");
  return `<section class="block"><h2>参会人</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>姓名</th><th>角色</th><th>发言时长</th><th>轮次</th><th>提问</th><th>决策发起</th><th>待办承接</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div></section>`;
}

function buildStagesSection(meeting: Meeting): string {
  const cards = meeting.stages.map((stage, i) => {
    const kps = meeting.key_points.filter((k) => k.stage_id === stage.stage_id);
    const decs = meeting.decisions.filter((d) => d.stage_id === stage.stage_id);
    const acts = meeting.action_items.filter((a) => a.stage_id === stage.stage_id);
    const kpHtml = kps.map((kp) => `<li class="kp"><span class="dot dot-kp"></span>${escapeHtml(kp.text)} <em>${kp.type}</em></li>`).join("");
    const decHtml = decs.map((d) => `<li class="dec"><span class="dot dot-dec"></span>${escapeHtml(d.text)}</li>`).join("");
    const actHtml = acts.map((a) => `<li class="act"><span class="dot dot-act"></span>${escapeHtml(a.description)} <span class="owner">@${escapeHtml(nameOf(meeting, a.owner))}</span></li>`).join("");
    return `<article class="stage-card stage-${stage.stage_type}">
      <div class="stage-head">
        <span class="stage-no">${i + 1}</span>
        <h3>${escapeHtml(stage.title)}</h3>
        <span class="stage-dur">${formatDuration(stage.end_ts - stage.start_ts)}</span>
      </div>
      <p class="stage-sum">${escapeHtml(stage.summary)}</p>
      ${kps.length || decs.length || acts.length ? `<ul class="stage-items">${kpHtml}${decHtml}${actHtml}</ul>` : ""}
    </article>`;
  }).join("");
  return `<section class="block"><h2>阶段详情</h2><div class="stage-grid">${cards}</div></section>`;
}

function buildDecisionsSection(meeting: Meeting): string {
  if (meeting.decisions.length === 0) return "";
  const items = meeting.decisions.map((d) => `<li><span class="dot dot-dec"></span>${escapeHtml(d.text)} <span class="owner">提出 ${escapeHtml(nameOf(meeting, d.proposed_by))}</span></li>`).join("");
  return `<section class="block"><h2>决策汇总</h2><ul class="dec-list">${items}</ul></section>`;
}

function buildActionItemsSection(meeting: Meeting): string {
  if (meeting.action_items.length === 0) return "";
  const rows = meeting.action_items.map((a) => `<tr>
    <td>${escapeHtml(a.description)}</td>
    <td>${escapeHtml(nameOf(meeting, a.owner))}</td>
    <td><span class="pill pill-${a.priority}">${a.priority}</span></td>
    <td>${a.due_date ?? "-"}</td>
  </tr>`).join("");
  return `<section class="block"><h2>待办汇总</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>待办</th><th>负责人</th><th>优先级</th><th>截止</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div></section>`;
}

function buildOpenQuestionsSection(meeting: Meeting): string {
  if (meeting.open_questions.length === 0) return "";
  const items = meeting.open_questions.map((q) => `<li><span class="dot dot-q"></span>${escapeHtml(q.text)} <span class="owner">提出 ${escapeHtml(nameOf(meeting, q.raised_by))}</span></li>`).join("");
  return `<section class="block"><h2>未决问题</h2><ul class="q-list">${items}</ul></section>`;
}

function buildTopicsSection(meeting: Meeting): string {
  if (meeting.topics.length === 0) return "";
  const tags = meeting.topics.map((t) => `<span class="topic-tag">${escapeHtml(t.label)} <em>${t.utterance_ids.length}</em></span>`).join("");
  return `<section class="block"><h2>主题分布</h2><div class="topic-tags">${tags}</div></section>`;
}

function buildFooter(): string {
  return `<footer class="footer">由 meeting-analyzer 自动生成 · ${new Date().toISOString().slice(0, 19).replace("T", " ")}</footer>`;
}

function buildCss(): string {
  return `
:root{
  --bg:#f7f8fa; --card:#fff; --ink:#1a1a2e; --muted:#6b7280; --line:#e5e7eb;
  --brand:#3b82f6; --brand-dark:#1d4ed8; --kp:#f59e0b; --dec:#10b981; --act:#22c55e; --q:#ef4444;
  --radius:12px; --shadow:0 1px 3px rgba(0,0,0,.06),0 1px 2px rgba(0,0,0,.04);
}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--ink);line-height:1.6;-webkit-font-smoothing:antialiased;max-width:1200px;margin:0 auto;padding:24px}
.hero{background:linear-gradient(135deg,#1a1a2e,#3b82f6);color:#fff;border-radius:var(--radius);padding:28px 32px;margin-bottom:24px;box-shadow:var(--shadow)}
.hero h1{font-size:26px;font-weight:700;margin-bottom:10px}
.meta{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px}
.meta .kv{font-size:13px;opacity:.92}
.tag{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;background:rgba(255,255,255,.2)}
.tag-tencent_meeting{background:#0052d9}
.tag-feishu{background:#3370ff}
.badges{display:flex;flex-wrap:wrap;gap:8px}
.badge{font-size:12px;padding:4px 10px;border-radius:6px;background:rgba(255,255,255,.16)}
.badge-positive{background:#10b981}
.badge-negative{background:#ef4444}
.badge-neutral{background:#6b7280}
.block{background:var(--card);border-radius:var(--radius);padding:22px 26px;margin-bottom:20px;box-shadow:var(--shadow)}
.block h2{font-size:18px;font-weight:700;margin-bottom:14px;padding-bottom:8px;border-bottom:2px solid var(--line)}
.tldr{font-size:16px;font-weight:600;color:var(--brand-dark);padding:10px 14px;background:#eff6ff;border-radius:8px;margin-bottom:10px;border-left:4px solid var(--brand)}
.exec-summary{font-size:14px;color:#374151}
.diagram-wrap{overflow-x:auto;text-align:center}
.diagram{max-width:100%;border-radius:8px;border:1px solid var(--line)}
.snap-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.snap-card{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fafafa}
.snap-card img{width:100%;display:block;aspect-ratio:16/9;object-fit:cover}
.snap-card figcaption{padding:6px 10px;font-size:12px;color:var(--muted)}
.snap-card .ts{font-family:ui-monospace,monospace;font-weight:600;color:var(--brand)}
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:8px 12px;text-align:left;border-bottom:1px solid var(--line)}
th{font-weight:600;color:var(--muted);background:#f9fafb}
tbody tr:hover{background:#f9fafb}
.pill{padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;color:#fff}
.pill-high{background:var(--q)}
.pill-medium{background:var(--kp)}
.pill-low{background:var(--muted)}
.stage-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
.stage-card{border:1px solid var(--line);border-radius:10px;padding:14px;background:#fff;transition:box-shadow .2s}
.stage-card:hover{box-shadow:var(--shadow)}
.stage-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.stage-no{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:var(--brand);color:#fff;font-size:12px;font-weight:700;flex-shrink:0}
.stage-head h3{font-size:14px;font-weight:600;flex:1}
.stage-dur{font-size:12px;color:var(--muted);font-family:ui-monospace,monospace}
.stage-sum{font-size:12px;color:#4b5563;margin-bottom:10px}
.stage-items{list-style:none;display:flex;flex-direction:column;gap:6px}
.stage-items li{font-size:12px;display:flex;align-items:flex-start;gap:6px}
.stage-items em{color:var(--muted);font-style:normal;font-size:11px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex-shrink:0;margin-top:5px}
.dot-kp{background:var(--kp)}
.dot-dec{background:var(--dec)}
.dot-act{background:var(--act)}
.dot-q{background:var(--q)}
.owner{font-size:11px;color:var(--muted)}
.dec-list,.q-list{list-style:none;display:flex;flex-direction:column;gap:8px}
.dec-list li,.q-list li{display:flex;align-items:flex-start;gap:8px;font-size:13px}
.topic-tags{display:flex;flex-wrap:wrap;gap:8px}
.topic-tag{display:inline-block;padding:5px 12px;border-radius:999px;background:#eff6ff;color:var(--brand-dark);font-size:13px}
.topic-tag em{font-style:normal;font-size:11px;color:var(--muted);margin-left:4px}
.footer{text-align:center;color:var(--muted);font-size:12px;padding:20px}
@media(max-width:640px){.hero{padding:20px}.hero h1{font-size:20px}.stage-grid{grid-template-columns:1fr}}
`.trim();
}

function platformLabel(p: string): string {
  return p === "tencent_meeting" ? "腾讯会议" : p === "feishu" ? "飞书会议" : p;
}
function sentimentLabel(s: string): string {
  return s === "positive" ? "积极" : s === "negative" ? "审慎" : "中性";
}
function nameOf(meeting: Meeting, id: string): string {
  return meeting.participants.find((p) => p.speaker_id === id)?.display_name ?? id;
}
function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? path;
}
function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, "&quot;");
}
