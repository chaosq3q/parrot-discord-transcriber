import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  FileAudio,
  FileText,
  MessageSquare,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api, getSegments, getSessions } from "../api";
import { SegmentAudioPlayer } from "../room/SegmentAudioPlayer";
import type { Role, Segment, Session } from "../types";
import { SessionAssistant } from "./SessionAssistant";
import { Recordings } from "./Recordings";

export function History({ role }: { role: Role }) {
  const tracks = location.pathname === "/recordings";
  const [sessions, setSessions] = useState<Session[]>();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState(tracks ? "Tracks" : "Transcript");
  const [segments, setSegments] = useState<Segment[]>();
  const [older, setOlder] = useState(false);
  const [error, setError] = useState("");
  const download = useRef<HTMLDialogElement>(null);
  const requested = new URLSearchParams(location.search).get("session");
  const session = requested
    ? sessions?.find((item) => item.id === requested)
    : tracks
      ? sessions?.find((item) => item.status === "active") ||
        sessions?.find((item) => item.recording_count) ||
        sessions?.[0]
      : undefined;

  useEffect(() => {
    getSessions()
      .then(setSessions)
      .catch(() => setError("Could not load history."));
  }, []);

  useEffect(() => {
    if (!session || segments || tab !== "Transcript") return;
    getSegments(session.id, { limit: 30 })
      .then((items) => {
        setSegments(items);
        setOlder(items.length === 30);
      })
      .catch(() => setError("Could not load transcript."));
  }, [session, tab, segments]);

  if (!sessions) return <div className="page-state">{error || "Loading…"}</div>;
  if (!session) {
    const matches = sessions.filter((item) =>
      (item.guild_name + " " + item.voice_channel_name).toLowerCase().includes(search.trim().toLowerCase()),
    );
    return (
      <div className="desk-page">
        <header className="desk-heading">
          <h1>History</h1>
          <label className="history-search">
            <Search size={16} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Find a session"
              placeholder="Server or channel"
            />
          </label>
        </header>
        <div className="session-list">
          {matches.map((item) => (
            <a key={item.id} href={`/history?session=${encodeURIComponent(item.id)}`}>
              <span className="session-symbol">
                <MessageSquare size={19} />
              </span>
              <span>
                <strong>{item.voice_channel_name}</strong>
                <small>{item.guild_name}</small>
              </span>
              {item.status !== "stopped" && <b className="session-badge">{item.status}</b>}
              <span title="Captions">
                <FileText size={15} /> {item.transcript_count}
              </span>
              <span title="Audio clips attached to captions">
                <FileAudio size={15} /> {item.recording_count} {item.recording_count === 1 ? "clip" : "clips"}
              </span>
              <time>
                {new Date(item.started_at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
              </time>
              <ChevronRight size={17} />
            </a>
          ))}
          {!matches.length && <p>{sessions.length ? "No matching sessions" : "No sessions yet"}</p>}
        </div>
      </div>
    );
  }

  const ended = ["stopped", "failed"].includes(session.status);
  const url = `/api/sessions/${session.id}`;
  return (
    <div className="desk-page">
      <a className="back-link" href="/history">
        <ArrowLeft size={16} /> History
      </a>
      <header className="desk-heading">
        <div>
          <h1>{session.voice_channel_name}</h1>
          <small>
            {session.guild_name} ·{" "}
            {new Date(session.started_at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
          </small>
        </div>
        {role === "admin" && (
          <>
            <button className="outline-action" onClick={() => download.current?.showModal()}>
              <Download size={16} /> Export
            </button>
            <dialog className="desk-dialog" ref={download} aria-label="Export session">
              <form method="dialog">
                <h2>
                  Export
                  <button aria-label="Close export">
                    <X size={18} />
                  </button>
                </h2>
                <a href={url + "/export?format=srt&timebase=elapsed"}>Subtitles · SRT</a>
                <a href={url + "/export?format=txt&timebase=local"}>Transcript · TXT · Local time</a>
                <a href={url + "/export?format=txt&timebase=elapsed"}>Transcript · TXT · Elapsed time</a>
                <a href={url + "/export?format=csv"}>Transcript · CSV</a>
                <a href={url + "/export?format=json"}>Transcript · JSON</a>
                {ended && session.recording_count > 0 && (
                  <a href={url + "/recording/download"}>Caption clips · Mixed WAV</a>
                )}
              </form>
            </dialog>
          </>
        )}
      </header>
      <div className="desk-tabs">
        {["Transcript", "Tracks", ...(role === "admin" ? ["AI tools"] : [])].map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        {role === "admin" && ended && (
          <button
            className="delete-session"
            title="Delete session"
            aria-label="Delete session"
            onClick={async () => {
              if (
                !window.confirm(
                  `Delete “${session.voice_channel_name}”, its transcript and ${session.recording_count} recordings and all WAV backups? This cannot be undone.`,
                )
              )
                return;
              try {
                await api(url, { method: "DELETE" });
                location.replace("/history");
              } catch {
                setError("Could not delete this session.");
              }
            }}
          >
            <Trash2 size={17} />
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === "Transcript" && (
        <section className="archive-transcript">
          {older && (
            <button
              className="load-older-clips"
              onClick={async () => {
                const items = await getSegments(session.id, {
                  limit: 30,
                  beforeSequence: segments?.[0].sequence_number,
                });
                setSegments([...items, ...segments!]);
                setOlder(items.length === 30);
              }}
            >
              Load earlier captions
            </button>
          )}
          {segments?.map((segment) => (
            <div key={segment.id}>
              <time>
                {new Date(segment.audio_started_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </time>
              <strong>{segment.speaker.display_name}</strong>
              <p>{segment.corrected_text || segment.raw_text}</p>
              {segment.recording && <SegmentAudioPlayer compact recording={segment.recording} />}
            </div>
          ))}
          {!segments?.length && !error && <p>{segments ? "No captions" : "Loading…"}</p>}
        </section>
      )}
      {tab === "Tracks" && <Recordings role={role} session={session} />}
      {role === "admin" && (
        <div hidden={tab !== "AI tools"}>
          <SessionAssistant sessionId={session.id} />
        </div>
      )}
    </div>
  );
}
