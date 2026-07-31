import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Login } from "./Login";
import { I18nProvider } from "../i18n";

describe("Login", () => {
  beforeEach(() => localStorage.setItem("parrot.ui-locale", "zh-HK"));
  afterEach(() => cleanup());

  it("renders viewer and administrator access modes", () => {
    render(<I18nProvider><Login onLogin={vi.fn()} /></I18nProvider>);
    expect(screen.getByRole("button", { name: "觀看者" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "管理員" })).toBeInTheDocument();
    expect(screen.getByLabelText("存取碼")).toBeInTheDocument();
  });

  it("switches interface language without changing the access flow", () => {
    render(<I18nProvider><Login onLogin={vi.fn()} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(screen.getByRole("button", { name: "Viewer" })).toBeInTheDocument();
    expect(screen.getByLabelText("Access code")).toBeInTheDocument();
  });
});
