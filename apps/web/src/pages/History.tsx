import { useEffect, useState } from "react";
import {
  Archive,
  ChevronDown,
  Download,
  FileAudio,
  FileText,
  MessageSquare,
  Trash2,
  Volume2,
} from "lucide-react";
import { api, getSegments, getSessions } from "../api";
import { SegmentAudioPlayer } from "../room/SegmentAudioPlayer";
import type { Role, Segment, Session } from "../types";
import { useI18n } from "../i18n";

export function History({ role }: { role: Role }) {
  const { t, locale } = useI18n();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [segments, setSegments] = useState<Record<string, Segment[]>>({});
  const [hasOlder, setHasOlder] = useState<Record<string, boolean>>({});

  useEffect(() => {
    getSessions().then(setSessions);
  }, []);

  async function toggleSession(session: Session) {
    if (expanded === session.id) {
      setExpanded(null);
      return;
    }
    setExpanded(session.id);
    if (!segments[session.id]) {
      const loaded = await getSegments(session.id, { limit: 30 });
      setSegments((current) => ({ ...current, [session.id]: loaded }));
      setHasOlder((current) => ({ ...current, [session.id]: loaded.length === 30 }));
    }
  }

  async function loadOlder(session: Session) {
    const current = segments[session.id] || [];
    if (!current.length) return;
    const older = await getSegments(session.id, {
      limit: 30,
      beforeSequence: current[0].sequence_number,
    });
    setSegments((all) => ({
      ...all,
      [session.id]: [...older, ...(all[session.id] || [])],
    }));
    setHasOlder((all) => ({ ...all, [session.id]: older.length === 30 }));
  }

  async function removeSession(session: Session) {
    await api(`/api/sessions/${session.id}`, { method: "DELETE" });
    setSessions((all) => all.filter((item) => item.id !== session.id));
    setSegments((current) => {
      const next = { ...current };
      delete next[session.id];
      return next;
    });
    if (expanded === session.id) setExpanded(null);
  }

  return (
    <div className="content-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">
            <Archive size={13} /> {t("本機封存")}
          </span>
          <h1>{t("字幕歷史")}</h1>
          <p>{t("字幕及已選擇保存嘅逐段錄音，預設留在這部電腦 30 日。")}</p>
        </div>
      </header>
      <section className="history-list">
        {sessions.map((session) => (
          <div className="history-session" key={session.id}>
            <article>
              <time>
                {new Date(session.started_at).toLocaleDateString(locale, {
                  month: "short",
                  day: "numeric",
                })}
              </time>
              <div>
                <h2>{session.voice_channel_name}</h2>
                <p>
                  {session.guild_name} · {session.transcript_count} {t("則字幕")} ·{" "}
                  {session.recording_count} {t("段錄音")}
                </p>
              </div>
              <span className={`session-state ${session.status}`}>
                {session.status}
              </span>
              <div className="row-actions">
                <button onClick={() => toggleSession(session)}>
                  <Volume2 size={16} />
                  {t("查看")}
                  <ChevronDown
                    size={13}
                    className={expanded === session.id ? "rotated" : ""}
                  />
                </button>
                {role === "admin" && (
                  <>
                    <a href={`/api/sessions/${session.id}/export?format=srt`}>
                      <Download size={16} /> SRT
                    </a>
                    <a href={`/api/sessions/${session.id}/export?format=txt&timebase=local`}>
                      <FileText size={16} /> {t("TXT 本機")}
                    </a>
                    <a href={`/api/sessions/${session.id}/export?format=txt&timebase=elapsed`}>
                      <FileText size={16} /> {t("TXT 長度")}
                    </a>
                    {session.recording_count > 0 &&
                      ["stopped", "failed"].includes(session.status) && (
                        <a
                          className="complete-audio-download"
                          href={`/api/sessions/${session.id}/recording/download`}
                        >
                          <FileAudio size={16} /> {t("完整錄音")}
                        </a>
                      )}
                    {["stopped", "failed"].includes(session.status) && (
                      <button onClick={() => removeSession(session)}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
            {expanded === session.id && (
              <div className="history-clips">
                {hasOlder[session.id] && (
                  <button className="load-older-clips" onClick={() => loadOlder(session)}>
                    {t("載入更早記錄")}
                  </button>
                )}
                {(segments[session.id] || []).map((segment) => (
                  <div className="history-clip" key={segment.id}>
                    <span>
                      <img
                        src={segment.speaker.avatar_url || ""}
                        alt=""
                        hidden={!segment.speaker.avatar_url}
                      />
                      <b>{segment.speaker.display_name}</b>
                      <time>
                        {new Date(segment.audio_started_at).toLocaleTimeString(
                          [],
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </time>
                    </span>
                    <p>{segment.corrected_text || segment.raw_text}</p>
                    {segment.recording ? (
                      <SegmentAudioPlayer recording={segment.recording} />
                    ) : (
                      <small>{t("呢一段冇保存錄音")}</small>
                    )}
                  </div>
                ))}
                {!segments[session.id]?.length && <p>{t("呢個 session 暫時冇字幕。")}</p>}
              </div>
            )}
          </div>
        ))}
        {!sessions.length && (
          <div className="empty-list">
            <MessageSquare />
            <p>{t("完成的字幕 session 會出現在這裏。")}</p>
          </div>
        )}
      </section>
    </div>
  );
}
