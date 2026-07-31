import { useEffect, useMemo, useState } from "react";
import {
  Clock3,
  Download,
  FileAudio,
  FileText,
  Mic2,
  PauseCircle,
  PlayCircle,
  Radio,
  Users,
} from "lucide-react";
import {
  api,
  getRecordingTrackClips,
  getRecordingTracks,
  getSessions,
} from "../api";
import { SegmentAudioPlayer } from "../room/SegmentAudioPlayer";
import type {
  DashboardData,
  RecordingTrack,
  Role,
  Segment,
  Session,
} from "../types";
import { useI18n } from "../i18n";

type Timebase = "local" | "elapsed";

function duration(milliseconds: number) {
  const totalSeconds = Math.round(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function size(bytes: number) {
  return bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1_000))} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function clipTime(segment: Segment, session: Session, timebase: Timebase, locale: string) {
  if (timebase === "local") {
    return new Date(segment.audio_started_at).toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }
  return duration(
    Math.max(
      0,
      new Date(segment.audio_started_at).getTime() -
        new Date(session.started_at).getTime(),
    ),
  );
}

export function Recordings({ role }: { role: Role }) {
  const { t, locale } = useI18n();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [tracks, setTracks] = useState<RecordingTrack[]>([]);
  const [selectedSpeakerId, setSelectedSpeakerId] = useState("");
  const [clips, setClips] = useState<Segment[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [timebase, setTimebase] = useState<Timebase>("elapsed");
  const [live, setLive] = useState<DashboardData | null>(null);
  const [message, setMessage] = useState("");

  const session = sessions.find((item) => item.id === sessionId) || null;
  const selectedTrack =
    tracks.find((item) => item.speaker.id === selectedSpeakerId) || null;

  useEffect(() => {
    Promise.all([
      getSessions(),
      api<DashboardData>("/api/dashboard"),
    ]).then(([loadedSessions, dashboard]) => {
      setSessions(loadedSessions);
      setLive(dashboard);
      const preferred =
        dashboard.active_session ||
        loadedSessions.find((item) => item.recording_count > 0) ||
        loadedSessions[0];
      if (preferred) setSessionId(preferred.id);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    setTracks([]);
    setSelectedSpeakerId("");
    setClips([]);
    getRecordingTracks(sessionId).then((loaded) => {
      setTracks(loaded);
      if (loaded[0]) setSelectedSpeakerId(loaded[0].speaker.id);
    });
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !selectedSpeakerId) return;
    getRecordingTrackClips(sessionId, selectedSpeakerId, { limit: 30 }).then(
      (loaded) => {
        setClips(loaded);
        setHasOlder(loaded.length === 30);
      },
    );
  }, [sessionId, selectedSpeakerId]);

  async function loadOlder() {
    if (!session || !selectedSpeakerId || !clips.length) return;
    const older = await getRecordingTrackClips(session.id, selectedSpeakerId, {
      limit: 30,
      beforeSequence: clips[0].sequence_number,
    });
    setClips((current) => [...older, ...current]);
    setHasOlder(older.length === 30);
  }

  async function toggleRecording() {
    if (!session || role !== "admin") return;
    const updated = await api<Session>(
      `/api/sessions/${session.id}/recording`,
      {
        method: "PUT",
        body: JSON.stringify({ enabled: !session.recording_enabled }),
      },
    );
    setSessions((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
    setLive((current) =>
      current?.active_session?.id === updated.id
        ? { ...current, active_session: updated }
        : current,
    );
    setMessage(updated.recording_enabled ? t("分軌錄音已開始") : t("錄音已暫停"));
  }

  const activeHumans = useMemo(
    () => (live?.voice_members || []).filter((member) => !member.bot),
    [live],
  );

  if (loading) return <div className="page-state">{t("正在讀取錄音庫…")}</div>;

  return (
    <div className="content-page recording-page">
      <header className="page-header recording-page-header">
        <div>
          <span className="eyebrow"><Radio size={13} /> {t("分軌錄音器")}</span>
          <h1>{t("分軌錄音控制室")}</h1>
          <p>{t("每位 Discord 成員獨立一條聲軌，逐段預覽、下載及匯出完整記錄。")}</p>
        </div>
        {session && role === "admin" &&
          ["active", "starting"].includes(session.status) && (
            <button
              className={`record-master-button ${session.recording_enabled ? "recording" : ""}`}
              onClick={toggleRecording}
            >
              {session.recording_enabled ? <PauseCircle /> : <PlayCircle />}
              {session.recording_enabled ? t("暫停保存") : t("開始分軌錄音")}
            </button>
          )}
      </header>

      <section className="recording-toolbar">
        <label>
          <span>{t("對話 Session")}</span>
          <select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
            {sessions.map((item) => (
              <option value={item.id} key={item.id}>
                {new Date(item.started_at).toLocaleDateString(locale)} · {item.guild_name} / {item.voice_channel_name}
              </option>
            ))}
          </select>
        </label>
        <div className="timebase-control" aria-label={t("時間顯示模式")}>
          <span><Clock3 size={15} /> {t("時間軸")}</span>
          <button className={timebase === "local" ? "active" : ""} onClick={() => setTimebase("local")}>
            {t("本機時間")}
          </button>
          <button className={timebase === "elapsed" ? "active" : ""} onClick={() => setTimebase("elapsed")}>
            {t("錄音長度")}
          </button>
        </div>
        <div className="recording-summary">
          <span><Users size={16} /> {tracks.length} {t("條聲軌")}</span>
          <span><Mic2 size={16} /> {session?.recording_count || 0} {t("段")}</span>
        </div>
      </section>

      {message && <div className="recording-alert">{message}</div>}

      <div className="recording-layout">
        <aside className="track-rack">
          <div className="track-rack-title">
            <span>{t("聲軌")}</span><small>{activeHumans.length} {t("人在線")}</small>
          </div>
          {tracks.map((track, index) => {
            const member = activeHumans.find(
              (item) => item.id === track.speaker.discord_user_id,
            );
            return (
              <button
                key={track.speaker.id}
                className={`track-strip ${selectedSpeakerId === track.speaker.id ? "active" : ""}`}
                onClick={() => setSelectedSpeakerId(track.speaker.id)}
              >
                <span className="track-number">{String(index + 1).padStart(2, "0")}</span>
                <span className={`track-avatar ${member?.speaking ? "speaking" : ""}`}>
                  {track.speaker.avatar_url ? (
                    <img src={track.speaker.avatar_url} alt="" />
                  ) : (
                    track.speaker.display_name.slice(0, 1)
                  )}
                </span>
                <span className="track-name">
                  <b>{track.speaker.display_name}</b>
                  <small>{track.clip_count} {t("片錄音")} · {duration(track.duration_ms)}</small>
                </span>
                <i className={member?.speaking ? "live" : ""} />
              </button>
            );
          })}
          {!tracks.length && <div className="empty-track-rack">{t("呢個 session 未有保存錄音。")}</div>}
        </aside>

        <main className="track-preview">
          {selectedTrack && session ? (
            <>
              <header>
                <div>
                  <span className="preview-kicker">{t("聲軌預覽")}</span>
                  <h2>{selectedTrack.speaker.display_name}</h2>
                  <p>{selectedTrack.clip_count} {t("段")} · {duration(selectedTrack.duration_ms)} · {size(selectedTrack.size_bytes)}</p>
                </div>
                {role === "admin" && ["stopped", "failed"].includes(session.status) && (
                  <a
                    className="primary-download"
                    href={`/api/sessions/${session.id}/recording-tracks/${selectedTrack.speaker.id}/download`}
                  >
                    <Download size={17} /> {t("下載呢條聲軌")}
                  </a>
                )}
              </header>
              <div className="clip-timeline">
                {hasOlder && (
                  <button className="load-older-clips" onClick={loadOlder}>
                    {t("載入更早錄音")}
                  </button>
                )}
                {clips.map((clip, index) => (
                  <article className="recording-clip-card" key={clip.id}>
                    <span className="clip-index">{String(index + 1).padStart(2, "0")}</span>
                    <div className="clip-copy">
                      <time>{clipTime(clip, session, timebase, locale)}</time>
                      <p>{clip.corrected_text || clip.raw_text}</p>
                    </div>
                    {clip.recording && <SegmentAudioPlayer recording={clip.recording} />}
                  </article>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-preview"><FileAudio /><h2>{t("揀一條聲軌開始 Preview")}</h2></div>
          )}
        </main>
      </div>

      {session && role === "admin" && (
        <section className="recording-export-dock">
          <div><b>{t("匯出今次對話")}</b><span>{t("字幕同錄音使用同一個 session 封存")}</span></div>
          <a href={`/api/sessions/${session.id}/export?format=txt&timebase=local`}>
            <FileText size={16} /> {t("TXT 本機時間")}
          </a>
          <a href={`/api/sessions/${session.id}/export?format=txt&timebase=elapsed`}>
            <Clock3 size={16} /> {t("TXT 錄音長度")}
          </a>
          <a href={`/api/sessions/${session.id}/export?format=srt&timebase=elapsed`}>
            <FileText size={16} /> SRT
          </a>
          {session.recording_count > 0 && ["stopped", "failed"].includes(session.status) && (
            <a className="export-primary" href={`/api/sessions/${session.id}/recording/download`}>
              <FileAudio size={16} /> {t("完整混音 WAV")}
            </a>
          )}
        </section>
      )}
    </div>
  );
}
