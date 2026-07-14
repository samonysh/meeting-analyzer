import { runCommand, commandExists } from "../utils/exec.js";
import { genSequentialId } from "../utils/id.js";
import { midpoint } from "../utils/time.js";
import type { Meeting, Snapshot, KeyPoint, Decision, Stage, CaptureStrategy } from "../schemas/meeting.js";

export interface SnapshotOptions {
  videoPath?: string;
  outputDir: string;
  captureStrategy?: CaptureStrategy;
  dedup?: boolean;
  maxWidth?: number;
}

export async function extractSnapshots(
  meeting: Meeting,
  options: SnapshotOptions
): Promise<Snapshot[]> {
  const snapshots: Snapshot[] = [];
  if (!options.videoPath) return snapshots;

  const ffmpegOk = await commandExists("ffmpeg");
  if (!ffmpegOk) {
    console.warn("[snapshot] 未检测到 ffmpeg，跳过截图抽取。");
    return snapshots;
  }

  const targets = selectSnapshotTargets(meeting);
  const seenHashes = new Map<string, string>();

  for (const target of targets) {
    const ts = target.timestampMs;
    const snapId = genSequentialId("snap", snapshots.length);
    const fileName = `${snapId}.jpg`;
    const outPath = `${options.outputDir}/${fileName}`;

    const ok = await captureFrame(options.videoPath, ts, outPath, options.maxWidth ?? 1280);
    if (!ok) continue;

    const phash = await computePHash(outPath);
    if (options.dedup !== false && phash) {
      const dup = findDuplicate(phash, seenHashes);
      if (dup) continue;
      seenHashes.set(phash, snapId);
    }

    const snap: Snapshot = {
      snapshot_id: snapId,
      meeting_id: meeting.metadata.meeting_id,
      utterance_id: target.utteranceId,
      key_point_id: target.keyPointId,
      decision_id: target.decisionId,
      stage_id: target.stageId,
      timestamp_ms: ts,
      image_url: outPath,
      thumbnail_url: outPath,
      source_type: "screen_share",
      capture_strategy: options.captureStrategy ?? "midpoint",
      phash,
      confidence: 0.8,
    };
    snapshots.push(snap);
  }

  linkSnapshotsToEntities(meeting, snapshots);
  return snapshots;
}

interface SnapshotTarget {
  timestampMs: number;
  utteranceId?: string;
  keyPointId?: string;
  decisionId?: string;
  stageId?: string;
}

function selectSnapshotTargets(meeting: Meeting): SnapshotTarget[] {
  const targets: SnapshotTarget[] = [];
  const seenTs = new Set<number>();

  const add = (t: SnapshotTarget) => {
    const key = Math.floor(t.timestampMs / 5000);
    if (seenTs.has(key)) return;
    seenTs.add(key);
    targets.push(t);
  };

  for (const stage of meeting.stages) {
    add({ timestampMs: midpoint(stage.start_ts, stage.end_ts) * 1000, stageId: stage.stage_id });
  }
  for (const kp of meeting.key_points) {
    if (kp.importance_score >= 0.6) {
      const utt = meeting.utterances.find((u) => u.utterance_id === kp.supporting_utterances[0]);
      if (utt) add({ timestampMs: midpoint(utt.start_ts, utt.end_ts) * 1000, keyPointId: kp.key_point_id });
    }
  }
  for (const dec of meeting.decisions) {
    const utt = meeting.utterances.find((u) => u.speaker_id === dec.proposed_by);
    if (utt) add({ timestampMs: midpoint(utt.start_ts, utt.end_ts) * 1000, decisionId: dec.decision_id });
  }
  return targets.sort((a, b) => a.timestampMs - b.timestampMs);
}

async function captureFrame(
  videoPath: string,
  tsMs: number,
  outPath: string,
  maxWidth: number
): Promise<boolean> {
  const tsSec = (tsMs / 1000).toFixed(2);
  const scale = maxWidth > 0 ? `-vf scale=${maxWidth}:-1` : "";
  const cmd = `ffmpeg -y -ss ${tsSec} -i "${videoPath}" -frames:v 1 -q:v 2 ${scale} "${outPath}"`;
  const result = await runCommand(cmd, { timeout: 30000 });
  return result.code === 0;
}

async function computePHash(imagePath: string): Promise<string | undefined> {
  try {
    const result = await runCommand(
      `node -e "const fs=require('fs');const b=fs.readFileSync('${imagePath.replace(/\\/g, "/")}');const h=require('crypto').createHash('sha1').update(b).digest('hex');process.stdout.write(h.slice(0,16))"`,
      { timeout: 10000 }
    );
    if (result.code === 0 && result.stdout) return result.stdout.trim();
  } catch {
    // hash is best-effort
  }
  return undefined;
}

function findDuplicate(phash: string, seen: Map<string, string>): string | undefined {
  for (const existing of seen.keys()) {
    if (hammingDistance(phash, existing) < 4) return existing;
  }
  return undefined;
}

function hammingDistance(a: string, b: string): number {
  let dist = 0;
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    if (a[i] !== b[i]) dist++;
  }
  return dist;
}

function linkSnapshotsToEntities(meeting: Meeting, snapshots: Snapshot[]): void {
  for (const snap of snapshots) {
    if (snap.stage_id) {
      const stage = meeting.stages.find((s) => s.stage_id === snap.stage_id);
      if (stage && !stage.snapshots.includes(snap.snapshot_id)) stage.snapshots.push(snap.snapshot_id);
    }
    if (snap.key_point_id) {
      const kp = meeting.key_points.find((k) => k.key_point_id === snap.key_point_id);
      if (kp && !kp.snapshots.includes(snap.snapshot_id)) kp.snapshots.push(snap.snapshot_id);
    }
    if (snap.decision_id) {
      const dec = meeting.decisions.find((d) => d.decision_id === snap.decision_id);
      if (dec && !dec.snapshots.includes(snap.snapshot_id)) dec.snapshots.push(snap.snapshot_id);
    }
  }
  meeting.snapshots = snapshots;
}
