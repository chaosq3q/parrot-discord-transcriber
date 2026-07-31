import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, getPreferences, getSessions } from "../api";
import type { DashboardData, Preferences } from "../types";
import { Focus } from "./Focus";
import { I18nProvider } from "../i18n";

vi.mock("../api", () => ({
  api: vi.fn(),
  getPreferences: vi.fn(),
  getSegments: vi.fn(),
  getSessions: vi.fn(),
}));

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
  beforeEach(() => {
    localStorage.setItem("parrot.ui-locale", "zh-HK");
    vi.mocked(getSessions).mockResolvedValue([]);
    vi.mocked(getPreferences).mockResolvedValue(preferences);
  });

  it("renders at most six speaker tiles in the six-up grid", async () => {
    vi.mocked(api).mockResolvedValue(dashboardWithSpeakers(7));
    const { container } = render(<I18nProvider><Focus /></I18nProvider>);

    await waitFor(() =>
      expect(container.querySelectorAll(".focus-speaker")).toHaveLength(6),
    );

    expect(container.querySelector(".focus-grid")).toHaveClass("count-6");
    expect(screen.getByText("7 位 speaker")).toBeInTheDocument();
    expect(screen.getByText("顯示 6 / 6")).toBeInTheDocument();
    expect(
      screen.getByText("其餘 1 位會喺活躍時自動顯示"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Speaker 7")).not.toBeInTheDocument();
  });
});
