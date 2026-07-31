import { useEffect, useMemo, useRef, useState } from "react";
import {
  Languages,
  Maximize,
  Mic2,
  Radio,
  ScanLine,
  Sparkles,
  Users,
} from "lucide-react";
import { api, getPreferences, getSegments, getSessions } from "../api";
import {
  currentTranslation,
  displayTranslation,
  languageName,
  ROOM_LANGUAGES,
  speakerColor,
} from "../room/room-config";
import { mergeSegmentSnapshots } from "../room/segment-merge";
import { WordStream } from "../room/WordStream";
import type {
  DashboardData,
  Preferences,
  Segment,
  Translation,
  VoiceMember,
} from "../types";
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

export function Focus() {
  const { t } = useI18n();
  const focusPageRef = useRef<HTMLDivElement>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [live, setLive] = useState<DashboardData | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [connected, setConnected] = useState(false);
  const requested = useRef(new Set<string>());

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let disposed = false;

    Promise.all([getSessions(), getPreferences(), api<DashboardData>("/api/dashboard")])
      .then(async ([sessions, savedPreferences, dashboard]) => {
        if (disposed) return;
        setPreferences(savedPreferences);
        setLive(dashboard);
        const session =
          sessions.find((item) => item.status === "active") || sessions[0];
        if (!session) return;
        setSegments(await getSegments(session.id));
        const protocol = location.protocol === "https:" ? "wss" : "ws";
        const connect = () => {
          if (disposed) return;
          socket = new WebSocket(`${protocol}://${location.host}/api/ws`);
          socket.onopen = () => setConnected(true);
          socket.onclose = () => {
            setConnected(false);
            if (!disposed) retryTimer = window.setTimeout(connect, 1500);
          };
          socket.onerror = () => socket?.close();
          socket.onmessage = (message) => {
            const envelope = JSON.parse(message.data);
            if (envelope.event === "system.metrics") {
              setLive(envelope.payload);
            }
            if (envelope.session_id !== session.id) return;
            if (
              envelope.event === "segment.created" ||
              envelope.event === "segment.updated"
            ) {
              setSegments((current) =>
                mergeSegmentSnapshots(current, [envelope.payload]),
              );
            }
            if (envelope.event === "translation.updated") {
              setSegments((current) =>
                current.map((segment) =>
                  segment.id === envelope.payload.transcript_segment_id
                    ? {
                        ...segment,
                        translations: [
                          ...segment.translations.filter(
                            (translation) =>
                              translation.id !== envelope.payload.id,
                          ),
                          envelope.payload,
                        ],
                      }
                    : segment,
                ),
              );
            }
          };
        };
        connect();
      });

    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, []);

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
      (a, b) =>
        Number(Boolean(b.member?.speaking)) - Number(Boolean(a.member?.speaking)),
    );
  }, [segments, live?.voice_members]);
  const focusLayout = getFocusLayout(speakers.length);
  const visibleSpeakers = speakers.slice(0, focusLayout.visibleCount);

  useEffect(() => {
    if (!preferences?.show_translation || !preferences.target_language) return;
    for (const speaker of speakers) {
      const segment = speaker.segment;
      if (
        !segment ||
        new Date(segment.audio_ended_at).getTime() -
          new Date(segment.audio_started_at).getTime() <
          1_000 ||
        segment.status !== "final" ||
        currentTranslation(segment, preferences.target_language)
      ) {
        continue;
      }
      const key = `${segment.id}:${segment.revision}:${preferences.target_language}`;
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      api<Translation>("/api/translations/request", {
        method: "POST",
        body: JSON.stringify({
          segment_id: segment.id,
          target_language: preferences.target_language,
        }),
      }).catch(() => requested.current.delete(key));
    }
  }, [
    speakers,
    preferences?.show_translation,
    preferences?.target_language,
  ]);

  if (!preferences) return <div className="page-state">{t("正在準備大字模式…")}</div>;

  return (
    <div className="focus-page" ref={focusPageRef}>
      <header className="focus-header">
        <div>
          <span className={`focus-connection ${connected ? "online" : ""}`}>
            <i /> {connected ? "LIVE" : "RECONNECTING"}
          </span>
          <h1>{t("即時大字模式")}</h1>
          <p>
            <Users size={14} /> {t("{count} 位 speaker", { count: speakers.length })}
            <span className="focus-capacity">
              {t("顯示 {visible} / 6", { visible: focusLayout.visibleCount })}
            </span>
            {focusLayout.hiddenCount > 0 && (
              <span className="focus-overflow">
                {t("其餘 {count} 位會喺活躍時自動顯示", { count: focusLayout.hiddenCount })}
              </span>
            )}
          </p>
        </div>
        <div>
          <label>
            <Languages size={16} />
            <select
              value={preferences.target_language}
              onChange={(event) =>
                setPreferences({
                  ...preferences,
                  target_language: event.target.value,
                })
              }
            >
              {ROOM_LANGUAGES.map(([code, name]) => (
                <option value={code} key={code}>
                  {t(name)}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => focusPageRef.current?.requestFullscreen()}>
            <Maximize size={17} /> {t("全螢幕")}
          </button>
        </div>
      </header>

      <main
        className={`focus-grid ${focusLayout.className}`}
        data-speaker-count={focusLayout.visibleCount}
      >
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
          const translation = segment
            ? displayTranslation(segment, preferences.target_language)
            : undefined;
          const state = speaking
            ? "speaking"
            : transcribing
              ? "transcribing"
              : "idle";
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
                  <strong>{speaker.displayName}</strong>
                  <small>@{speaker.username}</small>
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
              <footer>
                <Sparkles size={14} />
                <span>
                  <small>{languageName(preferences.target_language, t)}</small>
                  {translation?.translated_text ||
                    (translation?.status === "retry"
                      ? t("翻譯自動重試中…")
                      : segment
                        ? t("準備翻譯…")
                        : "—")}
                </span>
              </footer>
            </article>
          );
        })}
        {!speakers.length && (
          <div className="focus-empty">
            <Radio />
            <h2>{t("等待 Discord speaker")}</h2>
            <p>{t("連接語音頻道後，每位成員會有自己一個大字 box。")}</p>
          </div>
        )}
      </main>
    </div>
  );
}
