import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  HardDrive,
  MicOff,
  AudioLines,
  Circle,
  LayoutGrid,
  Languages,
  Maximize,
  Pause,
  Settings2,
  Square,
  X,
} from "lucide-react";
import type { DashboardData, Preferences, Role, Session } from "../types";
import { ROOM_LANGUAGES } from "./room-config";
import { audioSize, recordingIndicator } from "./recording-status";
import { EngineStatus } from "./EngineStatus";
import { useI18n } from "../i18n";

interface RoomHeaderProps {
  session: Session | null;
  live: DashboardData;
  connected: boolean;
  focus: boolean;
  navigate: (path: string) => void;
  preferences: Preferences;
  onPreferencesChange: (patch: Partial<Preferences>) => void;
  role: Role;
  busy: boolean;
  onStop: (save: boolean) => void;
  recordingBusy: boolean;
  onToggleRecording: () => void;
}

export function RoomHeader({
  session,
  live,
  connected,
  focus,
  navigate,
  preferences,
  onPreferencesChange,
  role,
  busy,
  onStop,
  recordingBusy,
  onToggleRecording,
}: RoomHeaderProps) {
  const { t } = useI18n();
  const display = useRef<HTMLDialogElement>(null);
  const health = useRef<HTMLDialogElement>(null);
  const finish = useRef<HTMLDialogElement>(null);
  const mode = !preferences.show_translation
    ? "Original"
    : preferences.show_original
      ? "Both"
      : "Translation";
  // The server broadcasts metrics once a second, even in a silent room.
  const [stale, setStale] = useState(false);
  useEffect(() => {
    setStale(false);
    if (!session) return;
    const timer = window.setTimeout(() => setStale(true), 5000);
    return () => window.clearTimeout(timer);
  }, [live, session?.id]);
  const indicator = session && recordingIndicator(session, live, connected && !stale);
  const status = session && live.active_session?.id === session.id ? live.recording_status : null;
  const recordingDetails = session && (
    <div className="audio-details">
      {indicator?.tone === "ok" ? (
        <strong className="audio-state ok">Last WAV write · {status?.last_write_seconds}s ago</strong>
      ) : (
        <strong className={"audio-state " + indicator?.tone}>{indicator?.label}</strong>
      )}
      <div className="health-row">
        WAV backup <b>{status ? audioSize(status.backup_bytes) : "Unverified"}</b>
      </div>
      <div className="health-row">
        Caption clips <b>{session.recording_count}</b>
      </div>
      <div className="health-row">
        Captions <b>{session.transcript_count}</b>
      </div>
      {status && !status.backup_bytes && !session.recording_count && (
        <strong className="audio-state warn">No audio confirmed yet</strong>
      )}
    </div>
  );
  const problem =
    indicator?.tone === "error" ||
    !live.bot_connected ||
    !live.transcription_ready ||
    live.transcription_status === "error" ||
    (preferences.show_translation && !live.translation_ready);
  const recording = session?.recording_enabled;
  const cloud = [
    live.transcription_provider === "openai" && "Audio to OpenAI",
    preferences.show_translation &&
      live.translation_provider !== "lm_studio" &&
      `Text to ${live.translation_provider_label}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <header className="live-bar">
      <div className="live-identity">
        <div className="live-title">
          <h1 title={session?.guild_name}>{session?.voice_channel_name || "Live captions"}</h1>
          {indicator && (
            <button
              type="button"
              className={"audio-state " + indicator.tone}
              title="Recording details"
              onClick={() => health.current?.showModal()}
            >
              {indicator.tone === "off" ? (
                <MicOff size={14} />
              ) : indicator.tone === "ok" ? (
                <HardDrive size={14} />
              ) : (
                <AlertTriangle size={14} />
              )}
              <span role={indicator.tone === "error" ? "alert" : undefined}>{indicator.label}</span>
              {session && indicator.tone === "ok" && (
                <span>
                  · {session.recording_count} {session.recording_count === 1 ? "clip" : "clips"}
                </span>
              )}
            </button>
          )}
        </div>
        {session && !connected && <small>Reconnecting…</small>}
        {session && cloud && <small>{cloud}</small>}
      </div>
      {session && (
        <>
          <div className="switch-group" aria-label="Caption layout">
            <button
              title="Conversation"
              aria-label="Conversation"
              aria-pressed={!focus}
              onClick={() => navigate("/room")}
            >
              <AudioLines size={18} />
            </button>
            <button
              title="Focus view"
              aria-label="Focus view"
              aria-pressed={focus}
              onClick={() => navigate("/focus")}
            >
              <LayoutGrid size={17} />
            </button>
          </div>
          <button
            className="tool"
            title="Full screen"
            aria-label="Full screen"
            onClick={(e) =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : e.currentTarget.closest(".room-page")?.requestFullscreen()
            }
          >
            <Maximize size={17} />
          </button>
        </>
      )}
      {preferences.show_translation && (
        <label className="live-language">
          <Languages size={16} />
          <select
            aria-label={t("目標翻譯語言")}
            value={preferences.target_language}
            onChange={(event) => onPreferencesChange({ target_language: event.target.value })}
          >
            {ROOM_LANGUAGES.map(([code, name]) => (
              <option key={code} value={code}>
                {t(name)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        className="tool"
        title="Display settings"
        aria-label="Display settings"
        onClick={() => display.current?.showModal()}
      >
        <Settings2 size={19} />
      </button>
      <button
        className={`tool health-indicator ${problem ? "attention" : ""}`}
        title={problem ? "Health · Check connection or models" : "Health"}
        aria-label="Health"
        onClick={() => health.current?.showModal()}
      >
        <Activity size={19} />
      </button>
      {session && role === "admin" && (
        <>
          <button
            className={`capture-action ${recording ? "recording" : ""}`}
            title={recording ? "Pause recording" : "Start recording"}
            disabled={recordingBusy || busy}
            onClick={onToggleRecording}
          >
            {recording ? <Pause size={13} fill="currentColor" /> : <Circle size={10} fill="currentColor" />}
            {recording ? "Pause recording" : session?.recording_started_at ? "Resume recording" : "Record"}
          </button>
          <button className="finish-action" disabled={busy} onClick={() => finish.current?.showModal()}>
            <Square size={11} fill="currentColor" /> {busy ? "Ending…" : "End"}
          </button>
          <dialog className="desk-dialog" aria-label="End session" ref={finish}>
            <form method="dialog">
              <h2>
                End {session.voice_channel_name}?
                <button aria-label="Cancel">
                  <X size={18} />
                </button>
              </h2>
              {recordingDetails}
              <button className="primary-action" onClick={() => onStop(true)}>
                End and save to History
              </button>
              <button
                className="discard-action"
                onClick={() => {
                  if (window.confirm("Discard this session, including all captions and recordings?"))
                    onStop(false);
                }}
              >
                End and discard
              </button>
            </form>
          </dialog>
        </>
      )}
      <dialog className="desk-dialog" ref={display} aria-label="Display settings">
        <form method="dialog">
          <h2>
            Display settings
            <button aria-label="Close display settings">
              <X size={18} />
            </button>
          </h2>
          <div className="switch-group">
            {["Original", "Both", "Translation"].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() =>
                  onPreferencesChange({
                    show_original: value !== "Translation",
                    show_translation: value !== "Original",
                  })
                }
              >
                {value}
              </button>
            ))}
          </div>
          {!focus && (
            <label>
              Font size
              <select
                value={preferences.font_size}
                onChange={(e) => onPreferencesChange({ font_size: Number(e.target.value) })}
              >
                {Array.from({ length: 17 }, (_, i) => (
                  <option key={i} value={12 + i}>
                    {12 + i} px
                  </option>
                ))}
              </select>
            </label>
          )}
          {(
            [
              ["show_provisional", "Live drafts"],
              ["auto_scroll", "Auto-scroll"],
              ["show_mandarin_pinyin", "Mandarin pinyin"],
              ["show_timestamps", "Timestamps"],
              ["show_language_labels", "Language labels"],
            ] as const
          ).map(
            ([key, label]) =>
              (!focus || key === "show_provisional") && (
                <label key={key}>
                  {label}
                  <input
                    type="checkbox"
                    checked={preferences[key]}
                    onChange={(e) => onPreferencesChange({ [key]: e.target.checked })}
                  />
                </label>
              ),
          )}
        </form>
      </dialog>
      <dialog className="desk-dialog" ref={health} aria-label="System health">
        <form method="dialog">
          <h2>
            Health
            <button aria-label="Close health">
              <X size={18} />
            </button>
          </h2>
          {recordingDetails}
          <div className="health-row">
            Discord <b>{live.bot_connected ? "Connected" : "Offline"}</b>
          </div>
          <EngineStatus live={live} />
          <a href="/dashboard#health">System diagnostics</a>
        </form>
      </dialog>
    </header>
  );
}
