import { AlertTriangle, Radio, ScanLine, Sparkles } from "lucide-react";
import type { Preferences, Segment, Translation, VoiceMember } from "../types";
import { AudioWave } from "./AudioWave";
import { languageName, speakerColor, translationText, type MessageActivity } from "./room-config";
import { SegmentAudioPlayer } from "./SegmentAudioPlayer";
import { MandarinPinyin } from "./MandarinPinyin";
import { WordStream } from "./WordStream";
import { useI18n } from "../i18n";

interface TranscriptMessageProps {
  pageText: string;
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
  text,
  segment,
  translation,
  targetLanguage,
  onRetry,
}: {
  text: string;
  segment: Segment;
  translation?: Translation;
  targetLanguage: string;
  onRetry: (translation: Translation) => void;
}) {
  const { t } = useI18n();
  const refreshing =
    Boolean(translation?.translated_text) && translation?.transcript_revision !== segment.revision;

  return (
    <div className="translation bubble-translation" title={languageName(targetLanguage, t)}>
      <Sparkles size={13} />
      <div>
        <p>{text}</p>
        {refreshing && <span className="translation-refreshing">{t("更新翻譯中")}</span>}
        {translation?.status === "failed" && (
          <button className="retry-translation" onClick={() => onRetry(translation)}>
            {t("重新翻譯")}
          </button>
        )}
      </div>
    </div>
  );
}

export function TranscriptMessage({
  pageText,
  segment,
  preferences,
  liveMember,
  activity,
  translation,
  onRetryTranslation,
}: TranscriptMessageProps) {
  const { t } = useI18n();
  const translated = translationText(preferences, segment, translation);
  const color = speakerColor(segment.speaker_id);
  const active = activity !== "complete";
  const activelyUpdating = activity === "speaking" || activity === "transcribing";
  const speaking = activity === "speaking";

  return (
    <article
      className={`message chat-message ${segment.status} activity-${activity} ${
        segment.corrected_text ? "manually-corrected" : ""
      }`}
      data-segment-id={segment.id}
    >
      <div className={`avatar ${color} ${speaking ? "speaking" : ""}`}>
        <span aria-hidden="true">{segment.speaker.display_name.slice(0, 1).toUpperCase()}</span>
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
          <span className="speaker-identity" title={segment.speaker.username || undefined}>
            <strong className={`speaker-name ${color}`}>{segment.speaker.display_name}</strong>
          </span>
          {preferences.show_language_labels && segment.source_language && (
            <small>{segment.source_language}</small>
          )}
          {preferences.show_timestamps && (
            <time>
              {new Date(segment.audio_started_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          )}
          {segment.recording && <SegmentAudioPlayer compact recording={segment.recording} />}
          {active && <ActivityBadge activity={activity} />}
          {segment.confidence !== null && segment.confidence < 0.7 && (
            <span className="confidence-warning">
              <AlertTriangle size={11} /> {t("低信心")} {Math.round(segment.confidence * 100)}%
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
              <MandarinPinyin text={pageText} />
            ) : (
              <WordStream text={pageText} provisional={segment.status === "provisional"} />
            )}
            {activelyUpdating && <span className="live-caret" />}
          </p>
        )}

        {translated && (
          <TranslationBlock
            text={translated}
            segment={segment}
            translation={translation}
            targetLanguage={preferences.target_language}
            onRetry={onRetryTranslation}
          />
        )}

        {preferences.show_translation && !!translation?.uncertain_terms.length && (
          <span className="uncertain">
            {t("不確定詞")}
            {translation.uncertain_terms.map((term) => (
              <em key={term}>{term}</em>
            ))}
          </span>
        )}
      </div>
    </article>
  );
}
