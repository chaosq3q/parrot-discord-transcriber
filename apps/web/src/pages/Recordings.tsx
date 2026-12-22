import { useEffect, useState } from "react";
import { Clock3, Download, FileAudio, Mic2, Users } from "lucide-react";
import { api, getRecordingTrackClips, getRecordingTracks } from "../api";
import { audioSize } from "../room/recording-status";
import { SegmentAudioPlayer } from "../room/SegmentAudioPlayer";
import type { RecordingTrack, Role, Segment, Session } from "../types";
import { useI18n } from "../i18n";

type Timebase = "local" | "elapsed";

function duration(milliseconds: number) {
  const totalSeconds = Math.round(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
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
    Math.max(0, new Date(segment.audio_started_at).getTime() - new Date(session.started_at).getTime()),
  );
}

export function Recordings({ role, session }: { role: Role; session: Session }) {
  const { t, locale } = useI18n();
  const sessionId = session.id;
  const [backups, setBackups] = useState<{ files: Record<string, number>; failed: boolean }>();
  const canDownload = role === "admin" && ["stopped", "failed"].includes(session.status);
  const [tracks, setTracks] = useState<RecordingTrack[]>([]);
  const [selectedSpeakerId, setSelectedSpeakerId] = useState("");
  const [clips, setClips] = useState<Segment[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [timebase, setTimebase] = useState<Timebase>("elapsed");
  const [expandedClipIds, setExpandedClipIds] = useState<Set<string>>(new Set());

  const selectedTrack = tracks.find((item) => item.speaker.id === selectedSpeakerId) || null;

  useEffect(() => {
    if (!canDownload) return;
    api<{ files: Record<string, number>; failed: boolean }>("/api/sessions/" + sessionId + "/backups")
      .then(setBackups)
      .catch(() => setBackups({ files: {}, failed: true }));
  }, [canDownload, sessionId]);

  useEffect(() => {
    getRecordingTracks(sessionId).then((loaded) => {
      setTracks(loaded);
      if (loaded[0]) setSelectedSpeakerId(loaded[0].speaker.id);
    });
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !selectedSpeakerId) return;
    let cancelled = false;
    setClips([]);
    setHasOlder(false);
    getRecordingTrackClips(sessionId, selectedSpeakerId, { limit: 30 }).then((loaded) => {
      if (cancelled) return;
      setClips(loaded);
      setExpandedClipIds(new Set());
      setHasOlder(loaded.length === 30);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, selectedSpeakerId]);

  function toggleExpandedClip(clipId: string) {
    setExpandedClipIds((current) => {
      const next = new Set(current);
      if (next.has(clipId)) next.delete(clipId);
      else next.add(clipId);
      return next;
    });
  }

  async function loadOlder() {
    if (!session || !selectedSpeakerId || !clips.length) return;
    const older = await getRecordingTrackClips(session.id, selectedSpeakerId, {
      limit: 30,
      beforeSequence: clips[0].sequence_number,
    });
    setClips((current) => [...older, ...current]);
    setHasOlder(older.length === 30);
  }

  return (
    <div className="session-tracks">
      {backups && !!Object.keys(backups.files).length && (
        <section className="wav-backups">
          <strong title="One WAV per speaker. Gaps without audio packets are omitted.">WAV backups</strong>
          {Object.entries(backups.files).map(([id, bytes]) => (
            <a key={id} href={"/api/sessions/" + sessionId + "/backups/" + id}>
              <Download size={15} />
              {tracks.find((track) => track.speaker.discord_user_id === id)?.speaker.display_name ||
                "Discord " + id}
              <span>{audioSize(bytes)}</span>
            </a>
          ))}
        </section>
      )}
      {backups?.failed && <p role="alert">Could not verify all WAV backups.</p>}
      {!session.recording_count ? (
        <p>{canDownload && !backups ? "Checking audio…" : "No caption clips"}</p>
      ) : (
        <>
          <section className="recording-toolbar">
            <div className="timebase-control" aria-label={t("時間顯示模式")}>
              <span>
                <Clock3 size={15} /> {t("時間軸")}
              </span>
              <button className={timebase === "local" ? "active" : ""} onClick={() => setTimebase("local")}>
                {t("本機時間")}
              </button>
              <button
                className={timebase === "elapsed" ? "active" : ""}
                onClick={() => setTimebase("elapsed")}
              >
                {t("錄音長度")}
              </button>
            </div>
            <div className="recording-summary">
              <span>
                <Users size={16} /> {tracks.length} {t("條聲軌")}
              </span>
              <span>
                <Mic2 size={16} /> {session?.recording_count || 0} {t("段")}
              </span>
            </div>
          </section>

          <div className="recording-layout">
            <aside className="track-rack">
              <div className="track-rack-title">
                <span>{t("聲軌")}</span>
              </div>
              {tracks.map((track, index) => {
                return (
                  <div
                    key={track.speaker.id}
                    className={`track-row ${selectedSpeakerId === track.speaker.id ? "active" : ""}`}
                  >
                    <button
                      className="track-strip"
                      onClick={() => setSelectedSpeakerId(track.speaker.id)}
                      aria-pressed={selectedSpeakerId === track.speaker.id}
                    >
                      <span className="track-number">{String(index + 1).padStart(2, "0")}</span>
                      <span className="track-avatar">
                        {track.speaker.avatar_url ? (
                          <img src={track.speaker.avatar_url} alt="" />
                        ) : (
                          track.speaker.display_name.slice(0, 1)
                        )}
                      </span>
                      <span className="track-name">
                        <b>{track.speaker.display_name}</b>
                        <small>
                          {track.clip_count} {t("片錄音")} · {duration(track.duration_ms)}
                        </small>
                      </span>
                    </button>
                  </div>
                );
              })}
              {!tracks.length && <div className="empty-track-rack">{t("呢個 session 未有保存錄音。")}</div>}
            </aside>

            <section className="track-preview">
              {selectedTrack && session ? (
                <>
                  <header>
                    <div>
                      <h2>{selectedTrack.speaker.display_name}</h2>
                      <p>
                        {selectedTrack.clip_count} {t("段")} · {duration(selectedTrack.duration_ms)} ·{" "}
                        {audioSize(selectedTrack.size_bytes)}
                      </p>
                    </div>
                    {canDownload && (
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
                          <button
                            type="button"
                            className={`clip-transcript ${expandedClipIds.has(clip.id) ? "expanded" : ""}`}
                            aria-expanded={expandedClipIds.has(clip.id)}
                            title={t(expandedClipIds.has(clip.id) ? "收起全文" : "展開全文")}
                            onClick={() => toggleExpandedClip(clip.id)}
                          >
                            {clip.corrected_text || clip.raw_text}
                          </button>
                        </div>
                        {clip.recording && <SegmentAudioPlayer recording={clip.recording} />}
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <div className="empty-preview">
                  <FileAudio />
                  <h2>{t("揀一條聲軌開始 Preview")}</h2>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
