import { Check, LockKeyhole } from "lucide-react";
import { Virtuoso } from "react-virtuoso";
import type {
  DashboardData,
  Preferences,
  Segment,
  Translation,
} from "../types";
import { AudioWave } from "./AudioWave";
import {
  latestProvisionalBySpeaker,
  messageActivity,
} from "./message-activity";
import { displayTranslation } from "./room-config";
import { TranscriptMessage } from "./TranscriptMessage";
import { useI18n } from "../i18n";

interface TranscriptStreamProps {
  segments: Segment[];
  preferences: Preferences;
  live: DashboardData | null;
  notice: string;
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
  notice,
  onRetryTranslation,
  onVisibleSegmentIdsChange,
  hasOlder,
  loadingOlder,
  onLoadOlder,
}: TranscriptStreamProps) {
  const { t } = useI18n();
  const latestProvisional = latestProvisionalBySpeaker(segments);

  return (
    <section
      className="transcript-stream chat-canvas virtualized-chat-canvas"
      style={{ fontSize: preferences.font_size }}
    >
      {notice && (
        <div className="room-notice virtual-room-notice">
          <Check size={14} /> {notice}
        </div>
      )}

      {!segments.length ? (
        <div className="empty-transcript chat-empty">
          <span className="empty-chat-orb">
            <AudioWave />
          </span>
          <h2>{t("等緊第一把聲音")}</h2>
          <p>
            {t("有人開始講嘢後，字幕會喺呢度逐段出現。少過一秒嘅短聲音會自動忽略。")}
          </p>
        </div>
      ) : (
        <Virtuoso
          className="virtual-transcript-list"
          data={segments}
          computeItemKey={(_index, segment) => segment.id}
          initialTopMostItemIndex={Math.max(0, segments.length - 1)}
          followOutput={preferences.auto_scroll ? "smooth" : false}
          increaseViewportBy={{ top: 320, bottom: 420 }}
          rangeChanged={({ startIndex, endIndex }) => {
            onVisibleSegmentIdsChange(
              segments
                .slice(startIndex, endIndex + 1)
                .map((segment) => segment.id),
            );
          }}
          components={{
            Header: () => (
              <div className="virtual-list-header">
                {hasOlder && (
                  <button
                    className="load-earlier-transcript"
                    onClick={onLoadOlder}
                    disabled={loadingOlder}
                  >
                    {loadingOlder ? t("正在載入…") : t("載入更早字幕")}
                  </button>
                )}
                <div className="chat-encryption-note">
                  <LockKeyhole size={12} />
                  {t("字幕只會喺你嘅 Parrot 本機服務處理")}
                </div>
                <div className="chat-date-divider">
                  <span>{t("即時對話")}</span>
                </div>
              </div>
            ),
            Footer: () => <div className="virtual-list-end" />,
          }}
          itemContent={(_index, segment) => {
            const liveMember = live?.voice_members.find(
              (member) => member.id === segment.speaker.discord_user_id,
            );
            return (
              <div className="virtual-message-row">
                <TranscriptMessage
                  segment={segment}
                  preferences={preferences}
                  liveMember={liveMember}
                  activity={messageActivity(segment, latestProvisional, live)}
                  translation={displayTranslation(
                    segment,
                    preferences.target_language,
                  )}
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
