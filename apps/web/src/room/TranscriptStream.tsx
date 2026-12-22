import { useEffect, useRef, useState } from "react";
import type { VirtuosoHandle } from "react-virtuoso";
import { captionPages } from "./caption-pages";
import { Virtuoso } from "react-virtuoso";
import type { DashboardData, Preferences, Segment, Translation } from "../types";
import { AudioWave } from "./AudioWave";
import { latestProvisionalBySpeaker, messageActivity } from "./message-activity";
import { displayTranslation } from "./room-config";
import { TranscriptMessage } from "./TranscriptMessage";
import { useI18n } from "../i18n";

interface TranscriptStreamProps {
  segments: Segment[];
  preferences: Preferences;
  live: DashboardData | null;
  onRetryTranslation: (translation: Translation) => void;
  onVisibleSegmentIdsChange: (ids: string[]) => void;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
}

export function TranscriptStream({
  segments,
  preferences,
  live,
  onRetryTranslation,
  onVisibleSegmentIdsChange,
  hasOlder,
  loadingOlder,
  onLoadOlder,
}: TranscriptStreamProps) {
  const { t } = useI18n();
  const latestProvisional = latestProvisionalBySpeaker(segments);
  const list = useRef<VirtuosoHandle>(null);
  const container = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(820);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const pageSize = Math.max(
    16,
    Math.floor((Math.min(820, width - 48) * 0.92 - 90) / preferences.font_size) * 4,
  );
  const following = useRef(true);
  const pages = segments.flatMap((segment) => {
    const text = segment.corrected_text || segment.raw_text;
    const texts = preferences.show_original ? captionPages(text, pageSize) : [text];
    return texts.map((text, index) => ({ segment, text, index, last: index === texts.length - 1 }));
  });

  return (
    <section
      ref={container}
      className="transcript-stream chat-canvas virtualized-chat-canvas"
      style={{ fontSize: preferences.font_size }}
    >
      {!segments.length ? (
        <div className="empty-transcript chat-empty">
          <span className="empty-chat-orb">
            <AudioWave />
          </span>
          <h2>{t("等緊第一把聲音")}</h2>
        </div>
      ) : (
        <Virtuoso
          ref={list}
          className="virtual-transcript-list"
          data={pages}
          computeItemKey={(_index, page) => `${page.segment.id}:${page.index}`}
          initialTopMostItemIndex={Math.max(0, pages.length - 1)}
          atBottomStateChange={(atBottom) => {
            following.current = atBottom;
          }}
          totalListHeightChanged={() => {
            if (preferences.auto_scroll && following.current) list.current?.autoscrollToBottom();
          }}
          followOutput={preferences.auto_scroll ? "smooth" : false}
          increaseViewportBy={{ top: 320, bottom: 420 }}
          rangeChanged={({ startIndex, endIndex }) => {
            onVisibleSegmentIdsChange(
              pages
                .slice(startIndex, endIndex + 1)
                .map((page) => page.segment.id)
                .filter((id, index, ids) => ids.indexOf(id) === index),
            );
          }}
          components={{
            Header: () => (
              <div className="virtual-list-header">
                {hasOlder && (
                  <button className="load-earlier-transcript" onClick={onLoadOlder} disabled={loadingOlder}>
                    {loadingOlder ? t("正在載入…") : t("載入更早字幕")}
                  </button>
                )}
              </div>
            ),
            Footer: () => <div className="virtual-list-end" />,
          }}
          itemContent={(_index, page) => {
            const { segment } = page;
            const liveMember = live?.voice_members.find(
              (member) => member.id === segment.speaker.discord_user_id,
            );
            return (
              <div className="virtual-message-row">
                <TranscriptMessage
                  pageText={page.text}
                  segment={page.last ? segment : { ...segment, recording: null }}
                  preferences={{
                    ...preferences,
                    show_translation: preferences.show_translation && page.last,
                  }}
                  liveMember={liveMember}
                  activity={messageActivity(segment, latestProvisional, live)}
                  translation={displayTranslation(segment, preferences.target_language)}
                  onRetryTranslation={onRetryTranslation}
                />
              </div>
            );
          }}
        />
      )}
    </section>
  );
}
