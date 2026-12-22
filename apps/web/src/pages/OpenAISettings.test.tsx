import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { OpenAISettings } from "./OpenAISettings";

vi.mock("../api", () => ({ api: vi.fn() }));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("OpenAI settings", () => {
  it("clears the key after saving and keeps it blank when changing model", async () => {
    vi.mocked(api).mockResolvedValueOnce({ configured: false, model: "gpt-4.1-mini" })
      .mockResolvedValueOnce({ configured: true, model: "gpt-4.1-mini" })
      .mockResolvedValueOnce({ configured: true, model: "gpt-4.1" });
    const onChange = vi.fn();
    render(<OpenAISettings onChange={onChange} />);
    const key = screen.getByLabelText("OpenAI API key");
    await waitFor(() => expect(key).toBeEnabled());
    fireEvent.change(key, { target: { value: "test-openai-credential-for-offline-tests" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and save OpenAI" }));
    await screen.findByText("Connection verified and saved.");
    expect(key).toHaveValue("");
    expect(onChange).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText("Summary and action items model ID"), { target: { value: "gpt-4.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and save OpenAI" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(api).toHaveBeenLastCalledWith("/api/config/openai", {
      method: "PUT", body: JSON.stringify({ api_key: null, model: "gpt-4.1" }),
    });
  });

  it("shows a failed verification and lets the user correct the input", async () => {
    vi.mocked(api).mockResolvedValueOnce({ configured: true, model: "gpt-4.1-mini" })
      .mockRejectedValueOnce(new Error("OpenAI quota or rate limit reached."));
    render(<OpenAISettings onChange={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText("OpenAI API key")).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Verify and save OpenAI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("quota or rate limit");
    expect(screen.getByRole("button", { name: "Verify and save OpenAI" })).toBeEnabled();
  });
});
