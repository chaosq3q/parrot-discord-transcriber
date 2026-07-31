import type { Segment, Translation } from "../types";

export function mergeSegment(existing: Segment, incoming: Segment): Segment {
  const translations = new Map<string, Translation>();
  for (const item of [...existing.translations, ...incoming.translations]) {
    translations.set(item.id, item);
  }
  if (existing.revision > incoming.revision) {
    return { ...existing, translations: [...translations.values()] };
  }
  return {
    ...incoming,
    translation_ready: incoming.translation_ready ?? existing.translation_ready,
    translations: [...translations.values()],
  };
}

export function mergeSegmentSnapshots(
  current: Segment[],
  snapshot: Segment[],
): Segment[] {
  const merged = new Map(current.map((segment) => [segment.id, segment]));
  for (const segment of snapshot) {
    const existing = merged.get(segment.id);
    merged.set(segment.id, existing ? mergeSegment(existing, segment) : segment);
  }
  return [...merged.values()].sort(
    (a, b) =>
      a.audio_started_at.localeCompare(b.audio_started_at) ||
      a.sequence_number - b.sequence_number,
  );
}
