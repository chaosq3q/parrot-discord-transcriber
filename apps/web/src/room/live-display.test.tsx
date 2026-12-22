import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Segment, Translation } from "../types";
import { currentTranslation, displayTranslation } from "./room-config";
import { WordStream } from "./WordStream";

function translation(
  revision: number,
  status: string,
  text: string,
): Translation {
  return {
    id: `${revision}:${status}`,
    transcript_segment_id: "segment",
    transcript_revision: revision,
    target_language: "en",
    translated_text: text,
    uncertain_terms: [],
    prompt_version: "test",
    created_at: `2026-07-24T00:00:0${revision}Z`,
    status,
    error: null,
  };
}

function segment(translations: Translation[]): Segment {
  return {
    id: "segment",
    session_id: "session",
    speaker_id: "speaker",
    sequence_number: 1,
    source_language: "zh",
    raw_text: "你好",
    corrected_text: null,
    audio_started_at: "2026-07-24T00:00:00Z",
    audio_ended_at: "2026-07-24T00:00:03Z",
    revision: 3,
    status: "provisional",
    confidence: 0.9,
    speaker: {
      id: "speaker",
      discord_user_id: "discord",
      username: "speaker",
      display_name: "Speaker",
      avatar_url: null,
      transcription_opt_out: false,
    },
    translations,
    recording: null,
  };
}

describe("live transcript display", () => {
  it("accepts the final transcript even when it corrects previously stable words", async () => {
    const view = render(<WordStream text="hello wor" provisional />);
    view.rerender(<WordStream text="hello world" provisional />);
    await waitFor(() => expect(screen.getByText("hello")).toHaveClass("committed"));

    view.rerender(<WordStream text="halo world" provisional={false} />);
    await waitFor(() => expect(view.container.textContent).toBe("halo world"));
  });

  it("keeps the previous completed translation visible during a new revision", () => {
    const previous = translation(2, "completed", "Hello");
    const exactPending = translation(3, "pending", "");
    const item = segment([previous, exactPending]);

    expect(currentTranslation(item, "en")).toBe(exactPending);
    expect(displayTranslation(item, "en")).toBe(previous);

    const withoutExact = segment([previous]);
    expect(currentTranslation(withoutExact, "en")).toBeUndefined();
    expect(displayTranslation(withoutExact, "en")).toBe(previous);
  });
});
