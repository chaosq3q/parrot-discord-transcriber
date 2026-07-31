import {
  AlertTriangle,
  CheckCheck,
  Radio,
  ScanLine,
  Sparkles,
} from "lucide-react";
import type {
  Preferences,
  Segment,
  Translation,
  VoiceMember,
} from "../types";
import { AudioWave } from "./AudioWave";
import {
  languageName,
  speakerColor,
  type MessageActivity,
} from "./room-config";
import { SegmentAudioPlayer } from "./SegmentAudioPlayer";
import { MandarinPinyin } from "./MandarinPinyin";
import { WordStream } from "./WordStream";
import { useI18n } from "../i18n";

interface TranscriptMessageProps {
  segment: Segment;
  preferences: Preferences;
  liveMember?: VoiceMember;
  activity: MessageActivity;
  translation?: Translation;
  onRetryTranslation: (translation: Translation) => void;
}

function ActivityBadge({ activity }: { activity: MessageActivity }) {
  const { t } = useI18n();
  if (activity === "speaking") {
    return (
      <span className="speaking-label">
        <AudioWave /> {t("正在說話")}
      </span>
    );
  }
  if (activity === "transcribing") {
    return (
      <span className="speaking-label">
        <ScanLine size={11} /> {t("轉錄中")}
      </span>
    );
  }
  if (activity === "settling") {
    return (
      <span className="speaking-label">
        <Radio size={11} /> {t("整理句尾 · 最多 10 秒")}
      </span>
    );
  }
  return null;
}

function TranslationBlock({
  segment,
  translation,
  targetLanguage,
  onRetry,
}: {
  segment: Segment;
  translation?: Translation;
  targetLanguage: string;
  onRetry: (translation: Translation) => void;
}) {
  const { t } = useI18n();
  const text =
    translation?.translated_text ||
    (translation?.status === "failed"
      ? t("翻譯語言驗證失敗，稍後重試")
      : translation?.status === "running"
        ? t("翻譯緊…")
        : translation?.status === "retry"
          ? t("翻譯暫時失敗，自動重試中…")
        : translation
          ? t("翻譯排隊中…")
          : segment.status === "final"
            ? t("畫面可見，準備翻譯…")
            : t("整段說話完成後翻譯"));
  const refreshing =
    Boolean(translation?.translated_text) &&
    translation?.transcript_revision !== segment.revision;

  return (
    <div className="translation bubble-translation">
      <Sparkles size={13} />
      <div>
        <small>{languageName(targetLanguage, t)}</small>
        <p>{text}</p>
        {refreshing && <span className="translation-refreshing">{t("更新翻譯中")}</span>}
        {translation?.status === "failed" && (
          <button
            className="retry-translation"
            onClick={() => onRetry(translation)}
          >
            {t("重新翻譯")}
          </button>
        )}
      </div>
    </div>
  );
}

export function TranscriptMessage({
  segment,
  preferences,
  liveMember,
  activity,
  translation,
  onRetryTranslation,
}: TranscriptMessageProps) {
  const { t } = useI18n();
  const color = speakerColor(segment.speaker_id);
  const active = activity !== "complete";
  const activelyUpdating =
    activity === "speaking" || activity === "transcribing";
  const speaking = activity === "speaking";

  return (
    <article
      className={`message chat-message ${segment.status} activity-${activity} ${
        segment.corrected_text ? "manually-corrected" : ""
      }`}
      data-segment-id={segment.id}
    >
      <div className={`avatar ${color} ${speaking ? "speaking" : ""}`}>
        <span aria-hidden="true">
          {segment.speaker.display_name.slice(0, 1).toUpperCase()}
        </span>
        {segment.speaker.avatar_url ? (
          <img
            src={segment.speaker.avatar_url}
            alt={`${segment.speaker.display_name}${t("嘅 Discord 頭像")}`}
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        ) : null}
        {speaking && liveMember?.speaking && <i />}
      </div>

      <div className="message-body chat-bubble">
        <div className="message-meta">
          <span className="speaker-identity">
            <strong className={`speaker-name ${color}`}>
              {segment.speaker.display_name}
            </strong>
            <small>@{segment.speaker.username || segment.speaker.discord_user_id}</small>
          </span>
          {active && <ActivityBadge activity={activity} />}
          {segment.confidence !== null && segment.confidence < 0.7 && (
            <span className="confidence-warning">
              <AlertTriangle size={11} /> {t("低信心")} {" "}
              {Math.round(segment.confidence * 100)}%
            </span>
          )}
        </div>

        {preferences.show_original && (
          <p
            className={`original ${
              segment.corrected_text ? "corrected" : ""
            } ${preferences.show_mandarin_pinyin ? "pinyin-enabled" : ""}`}
          >
            {preferences.show_mandarin_pinyin ? (
              <MandarinPinyin
                text={segment.corrected_text || segment.raw_text}
              />
            ) : (
              <WordStream
                text={segment.corrected_text || segment.raw_text}
                provisional={segment.status === "provisional"}
              />
            )}
            {activelyUpdating && <span className="live-caret" />}
          </p>
        )}

        {preferences.show_translation && (
          <TranslationBlock
            segment={segment}
            translation={translation}
            targetLanguage={preferences.target_language}
            onRetry={onRetryTranslation}
          />
        )}

        {segment.recording && (
          <SegmentAudioPlayer recording={segment.recording} />
        )}

        {!!translation?.uncertain_terms.length && (
          <span className="uncertain">
            {t("不確定詞")}
            {translation.uncertain_terms.map((term) => (
              <em key={term}>{term}</em>
            ))}
          </span>
        )}

        <div className="bubble-foot">
          <span>
            {preferences.show_language_labels &&
              (segment.source_language || t("偵測中"))}
            {segment.revision > 1 && ` · ${t("已更新")}`}
          </span>
          {preferences.show_timestamps && (
            <time>
              {new Date(segment.audio_started_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          )}
          {segment.status === "final" ? (
            <CheckCheck size={14} className="read-status" />
          ) : (
            <Radio
              size={12}
              className={`live-status ${
                activity === "settling" ? "settling-status" : ""
              }`}
            />
          )}
        </div>

      </div>
    </article>
  );
}
