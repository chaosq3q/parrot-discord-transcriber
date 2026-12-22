import { describe, expect, it } from "vitest";
import type { DashboardData, Session } from "../types";
import { recordingIndicator, recordingReceipt } from "./recording-status";

const session = {
  id: "s",
  recording_started_at: "2026-12-01T00:00:00Z",
  recording_enabled: true,
  recording_count: 0,
  transcript_count: 0,
  status: "active",
} as Session;
const status = {
  backup_bytes: 2400000,
  backup_count: 1,
  last_write_seconds: 0,
  backup_failed: false,
  clip_failed: false,
};
const dashboard = {
  active_session: session,
  voice_receive: { connected: true, listening: true },
  recording_status: status,
} as DashboardData;

describe("Recording evidence", () => {
  it("distinguishes enabled from written, even after resuming", () => {
    expect(recordingIndicator(session, dashboard, true).tone).toBe("ok");
    for (const override of [{ backup_bytes: 0 }, { last_write_seconds: null }, { last_write_seconds: 15 }]) {
      expect(
        recordingIndicator(session, { ...dashboard, recording_status: { ...status, ...override } }, true)
          .tone,
      ).toBe("warn");
    }
    expect(recordingIndicator({ ...session, recording_enabled: false }, dashboard, true).label).toBe(
      "Recording paused",
    );
    expect(
      recordingIndicator(
        { ...session, recording_enabled: false, recording_started_at: null },
        dashboard,
        true,
      ).label,
    ).toBe("Recording off");
  });

  it("stops showing green after connection loss or write failures", () => {
    expect(recordingIndicator(session, dashboard, false).tone).toBe("warn");
    expect(
      recordingIndicator(
        session,
        { ...dashboard, voice_receive: { connected: true, listening: false } },
        true,
      ).tone,
    ).toBe("error");
    for (const override of [{ clip_failed: true }, { backup_failed: true }]) {
      expect(
        recordingIndicator(session, { ...dashboard, recording_status: { ...status, ...override } }, true)
          .tone,
      ).toBe("error");
    }
  });

  it("distinguishes a verified WAV from a session with captions alone", () => {
    const ended = { ...session, status: "stopped" as const, recording_status: status };
    expect(recordingReceipt(ended)).toEqual({
      warning: false,
      text: "1 WAV · 2.4 MB · 0 clips · 0 captions",
    });
    const empty = {
      ...ended,
      transcript_count: 3,
      recording_status: { ...status, backup_bytes: 0, backup_count: 0 },
    };
    expect(recordingReceipt(empty)).toEqual({ warning: true, text: "No audio saved · 3 captions" });
    expect(recordingReceipt({ ...ended, recording_status: undefined }).warning).toBe(true);
    expect(recordingReceipt({ ...ended, status: "failed" }).warning).toBe(true);
  });
});
