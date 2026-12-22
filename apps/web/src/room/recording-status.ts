import type { DashboardData, RecordingStatus, Session } from "../types";

export function audioSize(bytes: number) {
  if (!bytes) return "0 B";
  return bytes < 1_000_000
    ? Math.max(1, Math.round(bytes / 1000)) + " KB"
    : (bytes / 1_000_000).toFixed(1) + " MB";
}

export function recordingIndicator(session: Session, live: DashboardData, fresh: boolean) {
  const status = live.recording_status;
  if (!fresh) return { tone: "warn", label: "Status unavailable" };
  if (!session.recording_enabled) {
    return { tone: "off", label: session.recording_started_at ? "Recording paused" : "Recording off" };
  }
  if (
    !status ||
    live.active_session?.id !== session.id ||
    live.active_session.recording_started_at !== session.recording_started_at
  ) {
    return { tone: "warn", label: "Checking audio…" };
  }
  if (status.backup_failed) return { tone: "error", label: "WAV backup error" };
  if (!live.voice_receive?.connected || !live.voice_receive.listening) {
    return { tone: "error", label: "Voice disconnected" };
  }
  if (status.clip_failed) return { tone: "error", label: "Clip save error" };
  if (status.last_write_seconds === null || !status.backup_bytes) {
    return { tone: "warn", label: "Waiting for audio" };
  }
  if (status.last_write_seconds >= 15) {
    return { tone: "warn", label: "No new audio · " + status.last_write_seconds + "s" };
  }
  return { tone: "ok", label: "WAV · " + audioSize(status.backup_bytes) };
}

export type StoppedSession = Session & { recording_status?: RecordingStatus };

export function recordingReceipt(session: StoppedSession) {
  const status = session.recording_status;
  if (!status) return { warning: true, text: "Audio unverified" };
  const clips = session.recording_count;
  const audio = status.backup_bytes > 0 || clips > 0;
  const failed = status.backup_failed || status.clip_failed || session.status === "failed";
  const parts = [];
  if (failed) parts.push("Check session");
  if (status.backup_failed) parts.push("WAV error");
  if (status.clip_failed) parts.push("Clip error");
  if (status.backup_bytes) parts.push(status.backup_count + " WAV · " + audioSize(status.backup_bytes));
  if (audio) parts.push(clips + (clips === 1 ? " clip" : " clips"));
  else if (status.backup_failed || status.clip_failed) parts.push("No audio verified");
  else
    parts.push(
      session.recording_started_at || session.recording_enabled ? "No audio saved" : "Recording was off",
    );
  parts.push(session.transcript_count + (session.transcript_count === 1 ? " caption" : " captions"));
  return { warning: failed || !audio, text: parts.join(" · ") };
}
