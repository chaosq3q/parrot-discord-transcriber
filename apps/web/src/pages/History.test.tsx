import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { History } from "./History";

vi.mock("../api", () => ({
  api: vi.fn(),
  getSessions: async () => [
    {
      id: "s1",
      voice_channel_name: "Studio",
      guild_name: "Team",
      status: "stopped",
      recording_count: 3,
      started_at: "2026-12-01T12:00:00Z",
    },
  ],
  getSegments: async () => [],
}));

describe("Session history", () => {
  afterEach(() => {
    history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("keeps admin actions out of the viewer's session", async () => {
    history.replaceState({}, "", "/history?session=s1");
    render(<History role="viewer" />);
    await screen.findByText("No captions");
    expect(screen.getByRole("button", { name: "Tracks" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Export|AI tools|Delete session/ })).toBeNull();
  });

  it("keeps the session intact when deletion is cancelled", async () => {
    history.replaceState({}, "", "/history?session=s1");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<History role="admin" />);
    await screen.findByText("No captions");
    fireEvent.click(screen.getByRole("button", { name: "Delete session" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("3 recordings"));
    expect(api).not.toHaveBeenCalled();
  });
});
