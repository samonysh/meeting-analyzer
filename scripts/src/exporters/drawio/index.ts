import type { Meeting } from "../../schemas/meeting.js";

export interface DrawioExportOptions {
  embedImages?: boolean;
  imagePathBase?: string;
}

export function exportDrawio(meeting: Meeting, _options: DrawioExportOptions = {}): string {
  const cells: string[] = [];
  cells.push('<mxCell id="0"/>');
  cells.push('<mxCell id="1" parent="0"/>');

  const titleId = "title";
  cells.push(node(titleId, meeting.metadata.title, {
    x: 40, y: 20, w: 1600, h: 50,
    style: "text;html=1;align=center;fontSize=20;fontStyle=1;fontColor=#1a1a2e;fillColor=none;strokeColor=none;",
  }));
  cells.push(node("meta", buildMetaLine(meeting), {
    x: 40, y: 70, w: 1600, h: 30,
    style: "text;html=1;align=center;fontSize=12;fontColor=#555;fillColor=none;strokeColor=none;",
  }));

  const participantBoxId = "participants_box";
  const participants = meeting.participants.slice(0, 6);
  cells.push(node(participantBoxId, `参会人 (${meeting.participants.length})`, {
    x: 1340, y: 120, w: 300, h: 40 + participants.length * 32,
    style: "rounded=1;whiteSpace=wrap;html=1;fillColor=#f5f5f7;strokeColor=#c7c7cc;fontSize=12;align=center;verticalAlign=top;",
  }));
  participants.forEach((p, i) => {
    cells.push(node(`p_${p.speaker_id}`, `${p.display_name} · ${p.role ?? "参与者"} · ${Math.floor(p.speaking_time_total / 60)}m`, {
      x: 1360, y: 160 + i * 32, w: 260, h: 28,
      style: `text;html=1;align=left;fontSize=11;fillColor=${i === 0 ? "#fff3cd" : "#ffffff"};strokeColor=#dee2e6;rounded=1;`,
    }));
  });

  const stageWidth = 240;
  const stageGap = 40;
  const startX = 40;
  const stageY = 140;
  const stages = meeting.stages;
  const wrapEvery = 3;
  stages.forEach((stage, i) => {
    const col = i % wrapEvery;
    const row = Math.floor(i / wrapEvery);
    const stageX = startX + col * (stageWidth + stageGap);
    const y = stageY + row * 420;

    const stageId = `stg_${stage.stage_id}`;
    const stageColor = stageColorFor(stage.stage_type);
    cells.push(node(stageId, `${stageIndexLabel(i)} ${stage.title}`, {
      x: stageX, y, w: stageWidth, h: 44,
      style: `rounded=1;whiteSpace=wrap;html=1;fillColor=${stageColor};strokeColor=#34495e;fontColor=#1a1a2e;fontStyle=1;fontSize=13;align=center;`,
    }));
    cells.push(node(`${stageId}_summary`, stage.summary, {
      x: stageX, y: y + 48, w: stageWidth, h: 60,
      style: "text;html=1;align=left;fontSize=10;fillColor=#fafafa;strokeColor=#e0e0e0;rounded=1;spacingLeft=4;spacingRight=4;",
    }));

    let itemY = y + 116;
    const stageKps = meeting.key_points.filter((k) => k.stage_id === stage.stage_id).slice(0, 4);
    for (const kp of stageKps) {
      cells.push(node(`kp_${kp.key_point_id}`, `★ ${kp.text}`, {
        x: stageX, y: itemY, w: stageWidth, h: 40,
        style: `rounded=1;whiteSpace=wrap;html=1;fillColor=#fffbe6;strokeColor=#ffd591;fontSize=10;align=left;spacingLeft=6;`,
      }));
      cells.push(edge(`e_${kp.key_point_id}`, stageId, `kp_${kp.key_point_id}`, "contains"));
      itemY += 46;
    }

    const stageDecs = meeting.decisions.filter((d) => d.stage_id === stage.stage_id).slice(0, 3);
    for (const dec of stageDecs) {
      cells.push(node(`dec_${dec.decision_id}`, `✓ ${dec.text}`, {
        x: stageX, y: itemY, w: stageWidth, h: 38,
        style: `rounded=1;whiteSpace=wrap;html=1;fillColor=#e6fffb;strokeColor=#87e8de;fontSize=10;align=left;spacingLeft=6;`,
      }));
      cells.push(edge(`e_${dec.decision_id}`, stageId, `dec_${dec.decision_id}`, "decides"));
      itemY += 44;
    }

    const stageActions = meeting.action_items.filter((a) => a.stage_id === stage.stage_id).slice(0, 3);
    for (const act of stageActions) {
      const owner = meeting.participants.find((p) => p.speaker_id === act.owner)?.display_name ?? act.owner;
      cells.push(node(`act_${act.action_id}`, `▶ ${act.description} @${owner}`, {
        x: stageX, y: itemY, w: stageWidth, h: 38,
        style: `rounded=1;whiteSpace=wrap;html=1;fillColor=#f6ffed;strokeColor=#b7eb8f;fontSize=10;align=left;spacingLeft=6;`,
      }));
      cells.push(edge(`e_${act.action_id}`, stageId, `act_${act.action_id}`, "action"));
      itemY += 44;
    }
  });

  for (let i = 1; i < stages.length; i++) {
    if (i % wrapEvery !== 0) {
      cells.push(edge(`flow_${i}`, `stg_${stages[i - 1].stage_id}`, `stg_${stages[i].stage_id}`, "next", true));
    }
  }

  const summaryId = "summary_box";
  cells.push(node(summaryId, "会议整体摘要", {
    x: 40, y: stageY + Math.ceil(stages.length / wrapEvery) * 420 + 10, w: 1260, h: 40,
    style: "rounded=1;whiteSpace=wrap;html=1;fillColor=#1a1a2e;strokeColor=#1a1a2e;fontColor=#ffffff;fontStyle=1;fontSize=14;align=center;",
  }));
  cells.push(node("summary_text", `${meeting.summary.tl_dr}\n\n${meeting.summary.executive_summary}`, {
    x: 40, y: stageY + Math.ceil(stages.length / wrapEvery) * 420 + 50, w: 1260, h: 80,
    style: "text;html=1;align=left;fontSize=11;fillColor=#f5f5f7;strokeColor=#c7c7cc;rounded=1;spacingLeft=8;spacingRight=8;spacingTop=6;",
  }));

  return wrapMxFile(cells.join("\n        "));
}

function stageColorFor(type: string): string {
  const map: Record<string, string> = {
    opening: "#d6e4ff",
    topic_discussion: "#e6f4ff",
    decision: "#e6fffb",
    q_and_a: "#fff1e6",
    brainstorm: "#f9e6ff",
    summary: "#fffbe6",
    closing: "#f5f5f7",
  };
  return map[type] ?? "#e6f4ff";
}

function stageIndexLabel(i: number): string {
  return `Stage ${i + 1}`;
}

function buildMetaLine(meeting: Meeting): string {
  const parts: string[] = [];
  parts.push(`平台：${meeting.metadata.platform}`);
  if (meeting.metadata.meeting_code) parts.push(`会议号：${meeting.metadata.meeting_code}`);
  if (meeting.metadata.actual_start) parts.push(`时间：${meeting.metadata.actual_start.slice(0, 16).replace("T", " ")}`);
  parts.push(`参会人：${meeting.participants.length}`);
  parts.push(`阶段：${meeting.stages.length}`);
  parts.push(`决策：${meeting.decisions.length}`);
  parts.push(`待办：${meeting.action_items.length}`);
  return parts.join("  |  ");
}

function node(id: string, label: string, geo: { x: number; y: number; w: number; h: number; style: string }): string {
  const escaped = escapeXml(label).replace(/\n/g, "&#10;");
  return `<mxCell id="${id}" value="${escaped}" style="${geo.style}" vertex="1" parent="1"><mxGeometry x="${geo.x}" y="${geo.y}" width="${geo.w}" height="${geo.h}" as="geometry"/></mxCell>`;
}

function edge(id: string, source: string, target: string, label: string, dashed = false): string {
  const style = dashed
    ? "edgeStyle=orthogonalEdgeStyle;rounded=1;dashed=1;strokeColor=#999;endArrow=open;endFill=1;fontSize=9;"
    : "edgeStyle=orthogonalEdgeStyle;rounded=1;strokeColor=#bfbfbf;endArrow=none;fontSize=9;";
  return `<mxCell id="${id}" value="${escapeXml(label)}" style="${style}" edge="1" parent="1" source="${source}" target="${target}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapMxFile(cellsXml: string): string {
  return `<mxfile host="meeting-analyzer" modified="${new Date().toISOString()}" version="22.0.0">
    <diagram name="会议概要图" id="meeting-overview">
      <mxGraphModel dx="1600" dy="1000" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1700" pageHeight="1100" math="0" shadow="0">
        <root>
        ${cellsXml}
        </root>
      </mxGraphModel>
    </diagram>
  </mxfile>`;
}
