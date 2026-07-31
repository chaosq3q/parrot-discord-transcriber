import type { DashboardData, Segment } from "../types";
import type { MessageActivity } from "./room-config";

function sameInstant(left?: string | null, right?: string | null) {
  if (!left || !right) return false;
  return new Date(left).getTime() === new Date(right).getTime();
}

export function latestProvisionalBySpeaker(segments: Segment[]) {
  const latest = new Map<string, Segment>();
  for (const segment of segments) {
    if (segment.status !== "provisional") continue;
    const existing = latest.get(segment.speaker.discord_user_id);
    if (!existing || existing.audio_started_at < segment.audio_started_at) {
      latest.set(segment.speaker.discord_user_id, segment);
    }
  }
  return latest;
}

export function messageActivity(
  segment: Segment,
  latestProvisional: Map<string, Segment>,
  live: DashboardData | null,
): MessageActivity {
  if (segment.status !== "provisional") return "complete";
  const speakerId = segment.speaker.discord_user_id;
  const isLatest = latestProvisional.get(speakerId)?.id === segment.id;
  if (!isLatest) return "settling";
  const member = live?.voice_members.find((item) => item.id === speakerId);
  if (member?.speaking) return "speaking";
  if (
    live?.transcribing_user_id === speakerId &&
    sameInstant(live.transcribing_audio_started_at, segment.audio_started_at)
  ) {
    return "transcribing";
  }
  return "settling";
}
