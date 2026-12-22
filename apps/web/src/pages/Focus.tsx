import { useEffect, useMemo } from "react";
import { Mic2, Radio, ScanLine, Sparkles } from "lucide-react";
import { displayTranslation, translationText, languageName, speakerColor } from "../room/room-config";
import { WordStream } from "../room/WordStream";
import type { DashboardData, Preferences, Segment, VoiceMember } from "../types";
import { getFocusLayout } from "./focus-layout";
import { useI18n } from "../i18n";

type FocusSpeaker = {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  member?: VoiceMember;
  segment?: Segment;
};

export function Focus({
  live,
  segments,
  preferences,
  onVisibleSegmentIdsChange,
}: {
  live: DashboardData | null;
  segments: Segment[];
  preferences: Preferences;
  onVisibleSegmentIdsChange: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  const speakers = useMemo<FocusSpeaker[]>(() => {
    const latest = new Map<string, Segment>();
    for (const segment of segments) {
      const speakerId = segment.speaker.discord_user_id;
      const existing = latest.get(speakerId);
      if (!existing || existing.audio_started_at < segment.audio_started_at) {
        latest.set(speakerId, segment);
      }
    }
    const members = (live?.voice_members || []).filter((member) => !member.bot);
    const result = new Map<string, FocusSpeaker>();
    for (const member of members) {
      result.set(member.id, {
        id: member.id,
        displayName: member.display_name,
        username: member.username,
        avatarUrl: member.avatar_url,
        member,
        segment: latest.get(member.id),
      });
    }
    for (const [id, segment] of latest) {
      if (!result.has(id)) {
        result.set(id, {
          id,
          displayName: segment.speaker.display_name,
          username: segment.speaker.username || id,
          avatarUrl: segment.speaker.avatar_url,
          segment,
        });
      }
    }
    return [...result.values()].sort(
      (a, b) => Number(Boolean(b.member?.speaking)) - Number(Boolean(a.member?.speaking)),
    );
  }, [segments, live?.voice_members]);
  const focusLayout = getFocusLayout(speakers.length);
  const visibleSpeakers = speakers.slice(0, focusLayout.visibleCount);

  useEffect(() => {
    onVisibleSegmentIdsChange(visibleSpeakers.flatMap(({ segment }) => (segment ? [segment.id] : [])));
  }, [speakers, onVisibleSegmentIdsChange]);

  return (
    <section className="focus-page">
      {focusLayout.hiddenCount > 0 && (
        <div
          className="focus-overflow"
          title={t("其餘 {count} 位會喺活躍時自動顯示", { count: focusLayout.hiddenCount })}
        >
          {t("{count} 位 speaker", { count: speakers.length })} ·{" "}
          {t("顯示 {visible} / 6", { visible: focusLayout.visibleCount })}
        </div>
      )}
      <div className={`focus-grid ${focusLayout.className}`} data-speaker-count={focusLayout.visibleCount}>
        {visibleSpeakers.map((speaker, index) => {
          const segment = speaker.segment;
          const speaking = Boolean(speaker.member?.speaking);
          const transcribing =
            live?.transcribing_user_id === speaker.id &&
            Boolean(
              segment &&
              new Date(live.transcribing_audio_started_at || 0).getTime() ===
                new Date(segment.audio_started_at).getTime(),
            );
          const translated =
            segment &&
            translationText(preferences, segment, displayTranslation(segment, preferences.target_language));
          const state = speaking ? "speaking" : transcribing ? "transcribing" : "idle";
          return (
            <article
              className={`focus-speaker ${state} ${speakerColor(speaker.id)}`}
              key={speaker.id}
              data-tile={index + 1}
            >
              <header>
                <span className="focus-avatar">
                  {speaker.avatarUrl ? (
                    <img src={speaker.avatarUrl} alt="" />
                  ) : (
                    speaker.displayName.slice(0, 1).toUpperCase()
                  )}
                  <i />
                </span>
                <span>
                  <strong title={speaker.username}>{speaker.displayName}</strong>
                </span>
                <b>
                  {speaking ? (
                    <>
                      <Mic2 size={14} /> {t("講緊嘢")}
                    </>
                  ) : transcribing ? (
                    <>
                      <ScanLine size={14} /> {t("轉錄中")}
                    </>
                  ) : (
                    <>
                      <Radio size={12} /> {t("等候")}
                    </>
                  )}
                </b>
              </header>
              {(preferences.show_original || !segment) && (
                <div className="focus-copy">
                  <p>
                    {segment ? (
                      <WordStream
                        text={segment.corrected_text || segment.raw_text}
                        provisional={segment.status === "provisional"}
                      />
                    ) : (
                      t("等待呢位 speaker 開始講嘢…")
                    )}
                  </p>
                  {segment?.status === "provisional" && <span className="live-caret" />}
                </div>
              )}
              {translated && (
                <footer className={!preferences.show_original ? "primary-translation" : ""}>
                  <Sparkles size={14} />
                  <span>
                    <small>{languageName(preferences.target_language, t)}</small>
                    {translated}
                  </span>
                </footer>
              )}
            </article>
          );
        })}
        {!speakers.length && (
          <div className="focus-empty">
            <Radio />
            <h2>{t("等待 Discord speaker")}</h2>
          </div>
        )}
      </div>
    </section>
  );
}
