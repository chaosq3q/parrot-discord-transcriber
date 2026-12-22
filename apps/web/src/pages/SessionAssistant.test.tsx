import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { SessionAssistant } from "./SessionAssistant";

vi.mock("../api", () => ({ api: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("Conversation tools", () => {
  it("runs only on demand and sends the chosen action and language", async () => {
    vi.mocked(api).mockResolvedValueOnce({
      action: "action_items", language: "en", text: "Alex: Review the release.",
      model: "gpt-4.1-mini", segment_count: 42, generated_at: "2026-11-04T00:00:00Z",
    });
    render(<SessionAssistant sessionId="test-session" />);
    expect(api).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Output language"), { target: { value: "en" } });
    fireEvent.click(screen.getByRole("button", { name: "Extract action items" }));
    expect(await screen.findByText("Alex: Review the release.")).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith("/api/sessions/test-session/ai", {
      method: "POST", body: JSON.stringify({ action: "action_items", language: "en" }),
    });
    expect(screen.getByText(/42 final captions/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download TXT" })).toBeInTheDocument();
  });

  it("shows a missing-key error and allows retry", async () => {
    vi.mocked(api).mockRejectedValueOnce(new Error("Configure your OpenAI API key in Dashboard first"));
    render(<SessionAssistant sessionId="test-session" />);
    fireEvent.click(screen.getByRole("button", { name: "Generate summary" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Configure your OpenAI API key");
    expect(screen.getByRole("button", { name: "Generate summary" })).toBeEnabled();
  });
});
