import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MandarinPinyin, pinyinRuns } from "./MandarinPinyin";

describe("MandarinPinyin", () => {
  it("adds tone-marked Mandarin pinyin to every Chinese character", async () => {
    render(<MandarinPinyin text="你好世界" />);

    await waitFor(() =>
      expect(document.querySelectorAll("ruby")).toHaveLength(4),
    );
    expect(screen.getByText("你").closest("ruby")?.querySelector("rt")?.textContent).toBe("nǐ");
    expect(screen.getByText("好").closest("ruby")?.querySelector("rt")?.textContent).toBe("hǎo");
  });

  it("keeps English, numbers and punctuation unchanged", async () => {
    const runs = await pinyinRuns("Hello，你好 2026!");
    const plainText = runs
      .filter((run) => run.kind === "text")
      .map((run) => run.value)
      .join("");

    expect(plainText).toBe("Hello， 2026!");
  });
});
