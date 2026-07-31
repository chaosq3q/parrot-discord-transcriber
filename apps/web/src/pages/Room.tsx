import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  getPreferences,
  getSegments,
  getSessions,
  savePreferences,
} from "../api";
import { RoomFooter } from "../room/RoomFooter";
import { RoomHeader } from "../room/RoomHeader";
import { mergeSegment, mergeSegmentSnapshots } from "../room/segment-merge";
import { TranscriptStream } from "../room/TranscriptStream";
import { VoicePresenceBar } from "../room/VoicePresenceBar";
import type {
  DashboardData,
  Preferences,
  Role,
  Segment,
  Session,
  Translation,
} from "../types";
import { localizedError, useI18n } from "../i18n";

export function Room({ role }: { role: Role }) {
  const { t } = useI18n();
  const [session, setSession] = useState<Session | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [connected, setConnected] = useState(false);
  const [live, setLive] = useState<DashboardData | null>(null);
  const [visibleSegmentIds, setVisibleSegmentIds] = useState<string[]>([]);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const requestedTranslations = useRef(new Set<string>());
  const lastEventSequence = useRef(0);
  const seenEventIds = useRef(new Set<string>());

  useEffect(() => {
    let disposed = false;
    Promise.all([
      getSessions(),
      getPreferences(),
      api<DashboardData>("/api/dashboard"),
    ])
      .then(async ([sessions, savedPreferences, dashboard]) => {
        const active =
          sessions.find((item) => item.status === "active") || sessions[0] || null;
        if (disposed) return;
        setSession(active);
        setPreferences(savedPreferences);
        setLive(dashboard);
        if (active) {
          const loadedSegments = await getSegments(active.id, { limit: 160 });
          if (!disposed) {
            setSegments(loadedSegments);
            setHasOlder(loadedSegments.length === 160);
          }
        }
      })
      .catch(() => {
        if (!disposed) setNotice(t("字幕房載入失敗，正在等待重新連線。"));
      });
    return () => {
      disposed = true;
    };
  }, [t]);

  useEffect(() => {
    if (!session) return;
    const sessionId = session.id;
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let disposed = false;

    function connect() {
      if (disposed) return;
      socket = new WebSocket(
        `${protocol}://${location.host}/api/ws?after=${lastEventSequence.current}`,
      );
      socket.onopen = () => {
        setConnected(true);
        getSegments(sessionId, { limit: 160 })
          .then((snapshot) =>
            setSegments((current) => mergeSegmentSnapshots(current, snapshot)),
          )
          .catch(() => undefined);
        api<DashboardData>("/api/dashboard").then(setLive).catch(() => undefined);
      };
      socket.onclose = () => {
        setConnected(false);
        if (!disposed) retryTimer = window.setTimeout(connect, 1500);
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = (message) => {
        const envelope = JSON.parse(message.data);
        if (envelope.event_id && seenEventIds.current.has(envelope.event_id)) return;
        if (envelope.event_id) {
          seenEventIds.current.add(envelope.event_id);
          if (seenEventIds.current.size > 1_000) seenEventIds.current.clear();
        }
        if (typeof envelope.sequence === "number") {
          lastEventSequence.current = Math.max(
            lastEventSequence.current,
            envelope.sequence,
          );
        }
        if (envelope.event === "system.metrics") {
          setLive(envelope.payload);
          return;
        }
        if (envelope.session_id !== sessionId) return;
        if (
          envelope.event === "segment.created" ||
          envelope.event === "segment.updated"
        ) {
          setSegments((current) =>
            mergeSegmentSnapshots(current, [envelope.payload]),
          );
        }
        if (envelope.event === "translation.updated") {
          if (
            envelope.payload.status === "failed" ||
            envelope.payload.status === "cancelled"
          ) {
            requestedTranslations.current.delete(
              `${envelope.payload.transcript_segment_id}:` +
                `${envelope.payload.transcript_revision}:` +
                `${envelope.payload.target_language}`,
            );
          }
          setSegments((current) =>
            current.map((segment) =>
              segment.id === envelope.payload.transcript_segment_id
                ? {
                    ...segment,
                    translations: [
                      ...segment.translations.filter(
                        (translation) => translation.id !== envelope.payload.id,
                      ),
                      envelope.payload,
                    ],
                  }
                : segment,
            ),
          );
        }
      };
    }

    connect();
    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [session?.id]);

  const handleVisibleSegments = useCallback((ids: string[]) => {
    setVisibleSegmentIds((current) =>
      current.length === ids.length &&
      current.every((item, index) => item === ids[index])
        ? current
        : ids,
    );
  }, []);

  const translationCandidates = useMemo(() => {
    const visibleIds = new Set(visibleSegmentIds);
    return segments.filter(
      (segment) =>
        visibleIds.has(segment.id) &&
        new Date(segment.audio_ended_at).getTime() -
          new Date(segment.audio_started_at).getTime() >=
          1_000 &&
        segment.status === "final",
    );
  }, [segments, visibleSegmentIds]);
  const translationCandidateSignature = useMemo(
    () =>
      translationCandidates
        .map((segment) => `${segment.id}:${segment.revision}`)
        .sort()
        .join("|"),
    [translationCandidates],
  );

  useEffect(() => {
    if (!preferences?.show_translation || !preferences.target_language) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      if (disposed) return;
      for (const segment of translationCandidates) {
        const key = `${segment.id}:${segment.revision}:${preferences.target_language}`;
        const existing = segment.translations.some(
          (translation) =>
            translation.target_language === preferences.target_language &&
            translation.transcript_revision === segment.revision &&
            !["failed", "cancelled"].includes(translation.status),
        );
        if (existing || requestedTranslations.current.has(key)) continue;
        requestedTranslations.current.add(key);
        api<Translation>("/api/translations/request", {
          method: "POST",
          body: JSON.stringify({
            segment_id: segment.id,
            target_language: preferences.target_language,
          }),
        })
          .then((translation) => {
            setSegments((current) =>
              current.map((item) =>
                item.id === segment.id
                  ? mergeSegment(item, {
                      ...item,
                      translations: [...item.translations, translation],
                    })
                  : item,
              ),
            );
          })
          .catch(() => requestedTranslations.current.delete(key));
      }
    }, 180);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [
    preferences?.show_translation,
    preferences?.target_language,
    translationCandidateSignature,
  ]);

  useEffect(() => {
    if (!preferences?.target_language) return;
    const timer = window.setTimeout(() => {
      api<{
        cancelled: number;
        cancelled_translation_ids: string[];
      }>("/api/translations/focus", {
        method: "POST",
        body: JSON.stringify({
          segment_ids: preferences.show_translation ? visibleSegmentIds : [],
          target_language: preferences.target_language,
        }),
      })
        .then((result) => {
          if (!result.cancelled_translation_ids.length) return;
          const cancelledIds = new Set(result.cancelled_translation_ids);
          setSegments((current) =>
            current.map((segment) => ({
              ...segment,
              translations: segment.translations.map((translation) =>
                cancelledIds.has(translation.id)
                  ? {
                      ...translation,
                      status: "cancelled",
                      error: "cancelled_outside_visible_window",
                    }
                  : translation,
              ),
            })),
          );
          requestedTranslations.current.clear();
        })
        .catch(() => undefined);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [
    preferences?.show_translation,
    preferences?.target_language,
    visibleSegmentIds.join("|"),
  ]);

  async function updatePreferences(patch: Partial<Preferences>) {
    if (!preferences) return;
    const next = { ...preferences, ...patch };
    setPreferences(next);
    await savePreferences(next);
  }

  async function retryTranslation(translation: Translation) {
    const key = segments
      .filter((segment) => segment.id === translation.transcript_segment_id)
      .map(
        (segment) =>
          `${segment.id}:${segment.revision}:${translation.target_language}`,
      )[0];
    if (key) requestedTranslations.current.delete(key);
    const updated = await api<Translation>(
      `/api/translations/${translation.id}/retry`,
      { method: "POST" },
    );
    setSegments((current) =>
      current.map((segment) =>
        segment.id === updated.transcript_segment_id
          ? {
              ...segment,
              translations: [
                ...segment.translations.filter((item) => item.id !== updated.id),
                updated,
              ],
            }
          : segment,
      ),
    );
  }

  async function loadOlderSegments() {
    if (!session || !segments.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await getSegments(session.id, {
        limit: 160,
        beforeSequence: segments[0].sequence_number,
      });
      setSegments((current) => mergeSegmentSnapshots(older, current));
      setHasOlder(older.length === 160);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function toggleSession() {
    if (!session || role !== "admin" || sessionBusy) return;
    setSessionBusy(true);
    setNotice("");
    try {
      if (session.status === "active" || session.status === "starting") {
        const stopped = await api<Session>(`/api/sessions/${session.id}/stop`, {
          method: "POST",
          body: JSON.stringify({ save_to_history: true }),
        });
        setSession(stopped);
        setNotice(t("字幕已停止，Bot 已離開語音頻道；記錄已保存到 History。"));
      } else {
        const started = await api<Session>("/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            guild_id: session.guild_id,
            guild_name: session.guild_name,
            voice_channel_id: session.voice_channel_id,
            voice_channel_name: session.voice_channel_name,
            recording_enabled: false,
          }),
        });
        setSession(started);
        setSegments([]);
        setNotice(t("Bot 已重新加入語音頻道，字幕開始。"));
      }
      setLive(await api<DashboardData>("/api/dashboard"));
      window.setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      setNotice(localizedError(error, t, "頻道控制失敗"));
    } finally {
      setSessionBusy(false);
    }
  }

  if (!preferences) return <div className="page-state">{t("正在載入字幕房…")}</div>;

  async function startRecording() {
    if (
      !session ||
      role !== "admin" ||
      recordingBusy ||
      session.recording_enabled ||
      !["active", "starting"].includes(session.status)
    ) {
      return;
    }
    setRecordingBusy(true);
    setNotice("");
    try {
      const updated = await api<Session>(
        `/api/sessions/${session.id}/recording`,
        {
          method: "PUT",
          body: JSON.stringify({ enabled: true }),
        },
      );
      setSession(updated);
      setNotice(t("錄音保存已啟動：由而家開始嘅語音會保存到今次歷史。"));
      window.setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      setNotice(localizedError(error, t, "未能開始保存錄音"));
    } finally {
      setRecordingBusy(false);
    }
  }

  const visibleSegments = segments.filter(
    (segment) =>
      (preferences.show_provisional || segment.status !== "provisional") &&
      (!preferences.speaker_filter.length ||
        preferences.speaker_filter.includes(segment.speaker_id)),
  );
  const humanMembers = (live?.voice_members || []).filter((member) => !member.bot);

  return (
    <div className="room-page whatsapp-room">
      <RoomHeader
        session={session}
        connected={connected}
        memberCount={humanMembers.length}
        messageCount={visibleSegments.length}
        preferences={preferences}
        onPreferencesChange={updatePreferences}
        role={role}
        busy={sessionBusy}
        onSessionToggle={toggleSession}
        recordingBusy={recordingBusy}
        onStartRecording={startRecording}
      />
      <VoicePresenceBar members={humanMembers} live={live} />
      <TranscriptStream
        segments={visibleSegments}
        preferences={preferences}
        live={live}
        notice={notice}
        onRetryTranslation={retryTranslation}
        onVisibleSegmentIdsChange={handleVisibleSegments}
        hasOlder={hasOlder}
        loadingOlder={loadingOlder}
        onLoadOlder={loadOlderSegments}
      />
      <RoomFooter
        connected={connected}
        preferences={preferences}
        onPreferencesChange={updatePreferences}
      />
    </div>
  );
}
