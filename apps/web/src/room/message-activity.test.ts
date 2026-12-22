import { describe, expect, it } from "vitest";
import type { DashboardData, Segment } from "../types";
import {
  latestProvisionalBySpeaker,
  messageActivity,
} from "./message-activity";

function segment(id: string, startedAt: string, status: Segment["status"]): Segment {
  return {
    id,
    session_id: "session",
    speaker_id: "speaker",
    sequence_number: Number(id),
    source_language: "zh",
    raw_text: id,
    corrected_text: null,
    audio_started_at: startedAt,
    audio_ended_at: startedAt,
    revision: 1,
    status,
    confidence: 0.9,
    speaker: {
      id: "speaker",
      discord_user_id: "discord-user",
      username: "user",
      display_name: "User",
      avatar_url: null,
      transcription_opt_out: false,
    },
    translations: [],
    recording: null,
  };
}

function dashboard(
  speaking: boolean,
  transcribingStart: string | null,
): DashboardData {
  return {
    uptime_seconds: 1,
    cpu_percent: 1,
    ram_percent: 1,
    ram_used_gb: 1,
    ram_total_gb: 2,
    gpu: {
      name: null,
      total_vram_mb: null,
      used_vram_mb: null,
      free_vram_mb: null,
      utilization_percent: null,
      temperature_c: null,
    },
    bot_connected: true,
    active_session: null,
    whisper_model: "large-v3",
    whisper_enabled: true,
    whisper_ready: true,
    transcription_provider: "whisper",
    transcription_model: "large-v3",
    transcription_enabled: true,
    transcription_ready: true,
    transcription_mode: "local",
    transcription_status: "ready",
    transcription_error: null,
    lm_studio_model: "qwen",
    translation_provider: "lm_studio",
    translation_provider_label: "LM Studio",
    translation_ready: true,
    translation_model: "qwen",
    translation_workers: 2,
    transcription_queue: 0,
    translation_queue: 0,
    audio_buffer_count: 1,
    open_segment_count: 1,
    voice_member_count: 1,
    voice_members: [
      {
        id: "discord-user",
        username: "user",
        display_name: "User",
        avatar_url: null,
        bot: false,
        muted: false,
        deafened: false,
        speaking,
      },
    ],
    transcribing_user_id: transcribingStart ? "discord-user" : null,
    transcribing_audio_started_at: transcribingStart,
    recent_errors: [],
    api_usage: {
      all_time: {
        requests: 0,
        successful_requests: 0,
        failed_requests: 0,
        source_characters: 0,
        request_characters: 0,
        response_characters: 0,
        request_bytes: 0,
        response_bytes: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        average_latency_ms: 0,
        p95_latency_ms: 0,
        last_request_at: null,
        providers: [],
      },
      active_session: null,
      pending_writes: 0,
      write_failures: 0,
    },
  };
}

describe("message activity", () => {
  it("does not mark every old message from the same speaker as speaking", () => {
    const oldMessage = segment("1", "2026-07-24T08:00:00Z", "provisional");
    const currentMessage = segment("2", "2026-07-24T08:01:00Z", "provisional");
    const latest = latestProvisionalBySpeaker([oldMessage, currentMessage]);

    expect(messageActivity(oldMessage, latest, dashboard(true, null))).toBe(
      "settling",
    );
    expect(messageActivity(currentMessage, latest, dashboard(true, null))).toBe(
      "speaking",
    );
  });

  it("matches transcription to the exact audio buffer", () => {
    const currentMessage = segment("2", "2026-07-24T08:01:00Z", "provisional");
    const latest = latestProvisionalBySpeaker([currentMessage]);

    expect(
      messageActivity(
        currentMessage,
        latest,
        dashboard(false, "2026-07-24T08:01:00+00:00"),
      ),
    ).toBe("transcribing");
  });

  it("always renders final messages as complete", () => {
    const finalMessage = segment("3", "2026-07-24T08:02:00Z", "final");
    expect(
      messageActivity(
        finalMessage,
        latestProvisionalBySpeaker([finalMessage]),
        dashboard(true, "2026-07-24T08:02:00Z"),
      ),
    ).toBe("complete");
  });
});
