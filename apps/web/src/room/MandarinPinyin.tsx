import { Fragment, useEffect, useState } from "react";

const HAN_RUN = /\p{Script=Han}+/gu;

type TextRun =
  | { kind: "text"; value: string }
  | { kind: "han"; characters: string[]; syllables: string[] };

type PinyinConverter = typeof import("pinyin-pro")["pinyin"];

let converterPromise: Promise<PinyinConverter> | null = null;

function loadConverter() {
  converterPromise ??= import("pinyin-pro").then((module) => module.pinyin);
  return converterPromise;
}

export async function pinyinRuns(text: string): Promise<TextRun[]> {
  const pinyin = await loadConverter();
  const runs: TextRun[] = [];
  let cursor = 0;

  for (const match of text.matchAll(HAN_RUN)) {
    const start = match.index;
    if (start > cursor) {
      runs.push({ kind: "text", value: text.slice(cursor, start) });
    }
    const characters = Array.from(match[0]);
    const syllables = pinyin(match[0], {
      type: "array",
      toneType: "symbol",
    }) as string[];
    runs.push({ kind: "han", characters, syllables });
    cursor = start + match[0].length;
  }

  if (cursor < text.length) {
    runs.push({ kind: "text", value: text.slice(cursor) });
  }
  return runs;
}

export function MandarinPinyin({ text }: { text: string }) {
  const [runs, setRuns] = useState<TextRun[] | null>(null);

  useEffect(() => {
    let disposed = false;
    setRuns(null);
    pinyinRuns(text).then((result) => {
      if (!disposed) setRuns(result);
    });
    return () => {
      disposed = true;
    };
  }, [text]);

  if (!runs) {
    return <span className="mandarin-pinyin loading">{text}</span>;
  }

  return (
    <span className="mandarin-pinyin" lang="zh-Latn-pinyin">
      {runs.map((run, runIndex) =>
        run.kind === "text" ? (
          <Fragment key={`text:${runIndex}`}>{run.value}</Fragment>
        ) : (
          run.characters.map((character, characterIndex) => (
            <ruby key={`han:${runIndex}:${characterIndex}`}>
              <span lang="zh">{character}</span>
              <rp>(</rp>
              <rt>{run.syllables[characterIndex] || ""}</rt>
              <rp>)</rp>
            </ruby>
          ))
        ),
      )}
    </span>
  );
}
