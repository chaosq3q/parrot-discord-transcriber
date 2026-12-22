import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DashboardData, Preferences, Segment } from "../types";
import { Focus } from "./Focus";
import { I18nProvider } from "../i18n";

const preferences: Preferences = {
  target_language: "en",
  show_original: true,
  show_translation: false,
  show_provisional: true,
  auto_scroll: true,
  speaker_filter: [],
  font_size: 18,
  show_timestamps: true,
  show_language_labels: true,
  show_mandarin_pinyin: false,
};

function dashboardWithSpeakers(count: number): DashboardData {
  return {
    voice_members: Array.from({ length: count }, (_, index) => ({
      id: `speaker-${index + 1}`,
      display_name: `Speaker ${index + 1}`,
      username: `speaker${index + 1}`,
      avatar_url: null,
      speaking: index === 0,
      bot: false,
    })),
  } as DashboardData;
}

describe("Focus", () => {
  it("shows identical text only once while keeping translation-only mode readable", () => {
    const segment = {
      id: "clip",
      revision: 1,
      status: "final",
      raw_text: "Hello",
      speaker: { discord_user_id: "speaker-1" },
      translations: [
        { target_language: "en", transcript_revision: 1, status: "completed", translated_text: "Hello" },
      ],
    } as Segment;
    const view = (show_original: boolean) => (
      <I18nProvider>
        <Focus
          live={dashboardWithSpeakers(1)}
          segments={[segment]}
          preferences={{ ...preferences, show_original, show_translation: true }}
          onVisibleSegmentIdsChange={vi.fn()}
        />
      </I18nProvider>
    );
    const { container, rerender } = render(view(true));
    expect(container.querySelector("footer")).toBeNull();
    expect(container.querySelector(".focus-copy")).toHaveTextContent("Hello");
    rerender(view(false));
    expect(container.querySelector(".focus-copy")).toBeNull();
    expect(container.querySelector("footer")).toHaveTextContent("Hello");
  });

  it("renders at most six speaker tiles in the six-up grid", async () => {
    const { container } = render(
      <I18nProvider>
        <Focus
          live={dashboardWithSpeakers(7)}
          segments={[]}
          preferences={preferences}
          onVisibleSegmentIdsChange={vi.fn()}
        />
      </I18nProvider>,
    );

    await waitFor(() => expect(container.querySelectorAll(".focus-speaker")).toHaveLength(6));

    expect(container.querySelector(".focus-grid")).toHaveClass("count-6");
    expect(screen.getByText(/7 speakers.*Showing 6 \/ 6/)).toHaveAttribute(
      "title",
      "Hidden speakers appear automatically when active · 1 remaining",
    );
    expect(screen.queryByText("Speaker 7")).not.toBeInTheDocument();
  });
});
