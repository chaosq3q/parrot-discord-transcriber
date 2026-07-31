import { describe, expect, it } from "vitest";
import { getFocusLayout, MAX_FOCUS_SPEAKERS } from "./focus-layout";

describe("focus layout", () => {
  it.each([
    [0, 0, 0, "count-0"],
    [1, 1, 0, "count-1"],
    [3, 3, 0, "count-3"],
    [6, 6, 0, "count-6"],
    [8, 6, 2, "count-6"],
  ])(
    "caps %i speakers at six",
    (total, visibleCount, hiddenCount, className) => {
      expect(getFocusLayout(total)).toEqual({
        visibleCount,
        hiddenCount,
        className,
      });
    },
  );

  it("exposes the monitor capacity", () => {
    expect(MAX_FOCUS_SPEAKERS).toBe(6);
  });
});
