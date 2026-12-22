import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, getPreferences, getSegments, savePreferences } from "../api";
import { canTranslate } from "../room/room-config";
import { JoinChannel } from "../room/JoinChannel";
import { recordingReceipt, type StoppedSession } from "../room/recording-status";
import { RoomHeader } from "../room/RoomHeader";
import { mergeSegment, mergeSegmentSnapshots } from "../room/segment-merge";
import { TranscriptStream } from "../room/TranscriptStream";
import { VoicePresenceBar } from "../room/VoicePresenceBar";
import { Focus } from "./Focus";
import type { DashboardData, Preferences, Role, Segment, Session, Translation } from "../types";
import { localizedError, useI18n } from "../i18n";

export function Room({
  role,
  focus,
  navigate,
}: {
  role: Role;
  focus: boolean;
  navigate: (path: string) => void;
}) {
  const { t } = useI18n();
  const [session, setSession] = useState<Session | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [connected, setConnected] = useState(false);
  const [live, setLive] = useState<DashboardData | null>(null);
  const [visibleSegmentIds, setVisibleSegmentIds] = useState<string[]>([]);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [receipt, setReceipt] = useState<StoppedSession | null>(null);
  const [notice, setNotice] = useState("");
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const requestedTranslations = useRef(new Set<string>());
  const lastEventSequence = useRef(0);
  const seenEventIds = useRef(new Set<string>());

  useEffect(() => {
    let disposed = false;
    Promise.all([getPreferences(), api<DashboardData>("/api/dashboard")])
      .then(([prefs, dashboard]) => {
        if (disposed) return;
        setPreferences(
          prefs.show_original || prefs.show_translation ? prefs : { ...prefs, show_original: true },
        );
        setLive(dashboard);
        setSession(dashboard.active_session);
      })
      .catch(() => setNotice("Could not load captions. Reload to try again."));
    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    if (!session) {
      // A viewer waiting in the room should follow the next session automatically.
      let disposed = false;
      const timer = window.setInterval(async () => {
        const dashboard = await api<DashboardData>("/api/dashboard");
        if (!disposed) {
          setLive(dashboard);
          if (dashboard.active_session) setReceipt(null);
          setSession(dashboard.active_session);
        }
      }, 3000);
      return () => {
        disposed = true;
        window.clearInterval(timer);
      };
    }
    const sessionId = session.id;
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let disposed = false;

    function connect() {
      if (disposed) return;
      socket = new WebSocket(`${protocol}://${location.host}/api/ws?after=${lastEventSequence.current}`);
      socket.onopen = () => {
        setConnected(true);
        getSegments(sessionId, { limit: 160 })
          .then((snapshot) => {
            if (disposed) return;
            setSegments((current) => mergeSegmentSnapshots(current, snapshot));
            setHasOlder(snapshot.length === 160);
          })
          .catch(() => undefined);
        api<DashboardData>("/api/dashboard")
          .then((dashboard) => {
            if (disposed) return;
            setLive(dashboard);
            if (dashboard.active_session?.id !== sessionId) changeSession(dashboard.active_session);
          })
          .catch(() => undefined);
      };
      socket.onclose = () => {
        if (disposed) return;
        setConnected(false);
        retryTimer = window.setTimeout(connect, 1500);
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
          lastEventSequence.current = Math.max(lastEventSequence.current, envelope.sequence);
        }
        if (envelope.event === "system.metrics") {
          setLive(envelope.payload);
          if (envelope.payload.active_session?.id === sessionId) setSession(envelope.payload.active_session);
          return;
        }
        if (envelope.session_id !== sessionId) return;
        if (envelope.event === "session.stopped") {
          changeSession(null);
          return;
        }
        if (envelope.event === "segment.created" || envelope.event === "segment.updated") {
          setSegments((current) => mergeSegmentSnapshots(current, [envelope.payload]));
        }
        if (envelope.event === "translation.updated") {
          if (envelope.payload.status === "failed" || envelope.payload.status === "cancelled") {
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
                      ...segment.translations.filter((translation) => translation.id !== envelope.payload.id),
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
      current.length === ids.length && current.every((item, index) => item === ids[index]) ? current : ids,
    );
  }, []);

  const translationCandidates = useMemo(() => {
    const visibleIds = new Set(visibleSegmentIds);
    return segments.filter((segment) => visibleIds.has(segment.id) && canTranslate(segment));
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
  }, [preferences?.show_translation, preferences?.target_language, translationCandidateSignature]);

  useEffect(() => {
    if (!session || !preferences?.target_language) return;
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
  }, [preferences?.show_translation, preferences?.target_language, visibleSegmentIds.join("|"), session?.id]);

  async function updatePreferences(patch: Partial<Preferences>) {
    if (!preferences) return;
    const next = { ...preferences, ...patch };
    setPreferences(next);
    try {
      await savePreferences(next);
    } catch {
      setPreferences(preferences);
      setNotice("Could not save display settings.");
    }
  }

  async function retryTranslation(translation: Translation) {
    const key = segments
      .filter((segment) => segment.id === translation.transcript_segment_id)
      .map((segment) => `${segment.id}:${segment.revision}:${translation.target_language}`)[0];
    if (key) requestedTranslations.current.delete(key);
    const updated = await api<Translation>(`/api/translations/${translation.id}/retry`, { method: "POST" });
    setSegments((current) =>
      current.map((segment) =>
        segment.id === updated.transcript_segment_id
          ? {
              ...segment,
              translations: [...segment.translations.filter((item) => item.id !== updated.id), updated],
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

  function changeSession(next: Session | null) {
    setSession(next);
    if (next) setReceipt(null);
    setSegments([]);
    setVisibleSegmentIds([]);
    setHasOlder(false);
    setConnected(false);
    setNotice("");
    requestedTranslations.current.clear();
  }

  async function stop(save: boolean) {
    if (!session) return;
    setSessionBusy(true);
    try {
      const result = await api<StoppedSession | { status: "discarded" }>(`/api/sessions/${session.id}/stop`, {
        method: "POST",
        body: JSON.stringify({ save_to_history: save }),
      });
      changeSession(null);
      if (result.status === "discarded") setNotice("Session discarded");
      else setReceipt(result);
    } catch (error) {
      setNotice(localizedError(error, t, "頻道控制失敗"));
    } finally {
      setSessionBusy(false);
    }
  }

  async function toggleRecording() {
    if (!session) return;
    setRecordingBusy(true);
    try {
      setSession(
        await api<Session>(`/api/sessions/${session.id}/recording`, {
          method: "PUT",
          body: JSON.stringify({ enabled: !session.recording_enabled }),
        }),
      );
      setNotice("");
    } catch {
      setNotice("Could not change recording.");
    } finally {
      setRecordingBusy(false);
    }
  }

  if (!preferences || !live) return <div className="page-state">{notice || t("正在載入字幕房…")}</div>;

  const summary = receipt && recordingReceipt(receipt);
  const visibleSegments = segments.filter(
    (segment) =>
      (preferences.show_provisional || segment.status !== "provisional") &&
      (!preferences.speaker_filter.length || preferences.speaker_filter.includes(segment.speaker_id)),
  );
  const humanMembers = (live?.voice_members || []).filter((member) => !member.bot);

  return (
    <div className="room-page">
      <RoomHeader
        session={session}
        live={live}
        connected={connected}
        focus={focus}
        navigate={navigate}
        preferences={preferences}
        onPreferencesChange={updatePreferences}
        role={role}
        busy={sessionBusy}
        onStop={stop}
        recordingBusy={recordingBusy}
        onToggleRecording={toggleRecording}
      />
      {!session && receipt && summary && (
        <div
          className={"room-feedback save-receipt" + (summary.warning ? " warning" : "")}
          role={summary.warning ? "alert" : "status"}
        >
          <strong>{summary.text}</strong>
          {receipt.recording_count || receipt.recording_status?.backup_bytes ? (
            <a href={"/recordings?session=" + encodeURIComponent(receipt.id)}>View audio</a>
          ) : (
            <a href={"/history?session=" + encodeURIComponent(receipt.id)}>View history</a>
          )}
          <button aria-label="Dismiss" onClick={() => setReceipt(null)}>
            ×
          </button>
        </div>
      )}
      {notice && (
        <button className="room-feedback" role="status" onClick={() => setNotice("")}>
          {notice} ×
        </button>
      )}
      {!session ? (
        <JoinChannel role={role} live={live} onStart={changeSession} />
      ) : focus ? (
        <Focus
          segments={visibleSegments}
          live={live}
          preferences={preferences}
          onVisibleSegmentIdsChange={handleVisibleSegments}
        />
      ) : (
        <>
          {!!humanMembers.length && <VoicePresenceBar members={humanMembers} live={live} />}
          <TranscriptStream
            segments={visibleSegments}
            preferences={preferences}
            live={live}
            onRetryTranslation={retryTranslation}
            onVisibleSegmentIdsChange={handleVisibleSegments}
            hasOlder={hasOlder}
            loadingOlder={loadingOlder}
            onLoadOlder={loadOlderSegments}
          />
        </>
      )}
    </div>
  );
}
