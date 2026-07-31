import {
  Circle,
  ChevronDown,
  Languages,
  LoaderCircle,
  MessageCircleMore,
  Mic2,
  Settings2,
  SpellCheck2,
  Square,
} from "lucide-react";
import type { Preferences, Role, Session } from "../types";
import { ROOM_LANGUAGES } from "./room-config";
import { useI18n } from "../i18n";

interface RoomHeaderProps {
  session: Session | null;
  connected: boolean;
  memberCount: number;
  messageCount: number;
  preferences: Preferences;
  onPreferencesChange: (patch: Partial<Preferences>) => void;
  role: Role;
  busy: boolean;
  onSessionToggle: () => void;
  recordingBusy: boolean;
  onStartRecording: () => void;
}

export function RoomHeader({
  session,
  connected,
  memberCount,
  messageCount,
  preferences,
  onPreferencesChange,
  role,
  busy,
  onSessionToggle,
  recordingBusy,
  onStartRecording,
}: RoomHeaderProps) {
  const { t } = useI18n();
  const active =
    session?.status === "active" ||
    session?.status === "starting" ||
    session?.status === "stopping";

  return (
    <header className="chat-room-header">
      <div className="chat-room-identity">
        <span className="channel-avatar">
          <MessageCircleMore size={22} />
          <i className={connected ? "online" : ""} />
        </span>
        <div>
          <h1>{session?.voice_channel_name || t("未開始字幕")}</h1>
          <p>
            {session
              ? `${session.guild_name} · ${memberCount} ${t("人在線")} · ${messageCount} ${t("段訊息")}`
              : t("請先到控制台連接 Discord 語音頻道")}
          </p>
        </div>
      </div>
      <div className="room-controls">
        <label className="select-control chat-language">
          <Languages size={17} />
          <select
            aria-label={t("目標翻譯語言")}
            value={preferences.target_language}
            onChange={(event) =>
              onPreferencesChange({ target_language: event.target.value })
            }
          >
            {ROOM_LANGUAGES.map(([code, name]) => (
              <option key={code} value={code}>
                {t(name)}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <button
          className={`pinyin-mode-toggle ${
            preferences.show_mandarin_pinyin ? "is-active" : ""
          }`}
          type="button"
          aria-pressed={preferences.show_mandarin_pinyin}
          title={
            preferences.show_mandarin_pinyin
              ? t("關閉普通話拼音")
              : t("為每個中文字顯示普通話拼音")
          }
          onClick={() =>
            onPreferencesChange({
              show_mandarin_pinyin: !preferences.show_mandarin_pinyin,
            })
          }
        >
          <SpellCheck2 size={17} />
          <span>{t("拼音")}</span>
        </button>
        <button className="icon-button chat-header-button" title={t("顯示設定")}>
          <Settings2 size={18} />
        </button>
        {role === "admin" && session && active && (
          <button
            className={`room-recording-toggle ${
              session.recording_enabled ? "is-recording" : ""
            }`}
            onClick={onStartRecording}
            disabled={recordingBusy || session.recording_enabled}
            title={
              session.recording_enabled
                ? t("錄音保存已啟動")
                : t("由而家開始保存所有錄音")
            }
          >
            {recordingBusy ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <Circle size={11} fill="currentColor" />
            )}
            <span>{session.recording_enabled ? t("錄音中") : t("開始錄音")}</span>
          </button>
        )}
        {role === "admin" && session && (
          <button
            className={`room-session-toggle ${active ? "is-active" : ""}`}
            onClick={onSessionToggle}
            disabled={busy || session.status === "stopping"}
            title={active ? t("停止字幕並保存") : t("重新開始字幕")}
            aria-label={active ? t("停止字幕並保存") : t("重新開始字幕")}
          >
            {busy ? (
              <LoaderCircle size={15} className="spin" />
            ) : active ? (
              <Square size={13} fill="currentColor" />
            ) : (
              <Mic2 size={15} />
            )}
            <span>{active ? t("停止") : t("開始")}</span>
          </button>
        )}
      </div>
    </header>
  );
}
