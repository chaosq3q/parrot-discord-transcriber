export const MAX_FOCUS_SPEAKERS = 6;

export type FocusLayout = {
  visibleCount: number;
  hiddenCount: number;
  className: string;
};

export function getFocusLayout(totalSpeakers: number): FocusLayout {
  const safeTotal = Math.max(0, Math.floor(totalSpeakers));
  const visibleCount = Math.min(safeTotal, MAX_FOCUS_SPEAKERS);
  return {
    visibleCount,
    hiddenCount: Math.max(0, safeTotal - visibleCount),
    className: `count-${visibleCount}`,
  };
}
