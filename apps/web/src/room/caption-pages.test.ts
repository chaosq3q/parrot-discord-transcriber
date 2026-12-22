import { describe, expect, it } from "vitest";
import { captionPages } from "./caption-pages";

describe("caption pages", () => {
  it("keeps every character of long mixed-language speech including the tail", () => {
    const text = "我仲未講完，this is a long sentence。🙂\n".repeat(100) + "最後一句";
    const pages = captionPages(text);
    expect(pages.join("")).toBe(text);
    expect(pages.at(-1)).toContain("最後一句");
    expect(pages.every(page => Array.from(page).length <= 120)).toBe(true);
  });
  it("keeps existing full pages stable as more speech arrives", () => {
    const text = "廣東話測試".repeat(100);
    expect(captionPages(text + "繼續講").slice(0, -1)).toEqual(captionPages(text).slice(0, -1));
  });
});
