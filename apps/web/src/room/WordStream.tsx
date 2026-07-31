import { useEffect, useState } from "react";

function tokenize(text: string): string[] {
  return [
    ...(text.match(
      /\s*(?:[\p{Script=Han}]|[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*|[^\s])/gu,
    ) || []),
  ];
}

function sameToken(left: string, right: string) {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();
}

function commonPrefix(left: string[], right: string[]) {
  const limit = Math.min(left.length, right.length);
  let index = 0;
  while (index < limit && sameToken(left[index], right[index])) index += 1;
  return index;
}

export function WordStream({
  text,
  provisional,
}: {
  text: string;
  provisional: boolean;
}) {
  const initial = tokenize(text);
  const [stream, setStream] = useState<{
    committed: string[];
    pending: string[];
    previous: string[];
  }>(() => ({
    committed: provisional ? [] : initial,
    pending: provisional ? initial : [],
    previous: provisional ? [] : initial,
  }));

  useEffect(() => {
    const incoming = tokenize(text);
    setStream((current) => {
      if (!provisional) {
        if (!current.committed.length) {
          return { committed: incoming, pending: [], previous: incoming };
        }
        return {
          committed: [
            ...current.committed,
            ...incoming.slice(current.committed.length),
          ],
          pending: [],
          previous: incoming,
        };
      }
      const stableThrough = commonPrefix(current.previous, incoming);
      const newlyCommitted =
        stableThrough > current.committed.length
          ? incoming.slice(current.committed.length, stableThrough)
          : [];
      const committed = [...current.committed, ...newlyCommitted];
      return {
        committed,
        pending: incoming.slice(committed.length),
        previous: incoming,
      };
    });
  }, [text, provisional]);

  return (
    <>
      {stream.committed.map((token, index) => (
        <span className="stream-token committed" key={`c:${index}:${token}`}>
          {token}
        </span>
      ))}
      {stream.pending.map((token, index) => (
        <span
          className="stream-token pending"
          key={`p:${index}:${token}`}
          style={{ animationDelay: `${Math.min(index, 10) * 32}ms` }}
        >
          {token}
        </span>
      ))}
    </>
  );
}
