import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Login } from "./Login";
import { I18nProvider } from "../i18n";

describe("Login", () => {
  afterEach(() => cleanup());

  it("renders viewer and administrator access modes", () => {
    render(<I18nProvider><Login onLogin={vi.fn()} /></I18nProvider>);
    expect(screen.getByRole("button", { name: "Viewer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Administrator" })).toBeInTheDocument();
    expect(screen.getByLabelText("Access code")).toBeInTheDocument();
  });

  it("renders an English-only interface", () => {
    render(<I18nProvider><Login onLogin={vi.fn()} /></I18nProvider>);
    expect(screen.queryByRole("button", { name: "EN" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "中" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Enter Parrot" })).toBeInTheDocument();
  });
});
