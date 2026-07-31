import type { Preferences } from "../types";
import { useI18n } from "../i18n";

interface RoomFooterProps {
  connected: boolean;
  preferences: Preferences;
  onPreferencesChange: (patch: Partial<Preferences>) => void;
}

export function RoomFooter({
  connected,
  preferences,
  onPreferencesChange,
}: RoomFooterProps) {
  const { t } = useI18n();
  return (
    <footer className="room-footer chat-composer">
      <span className={`footer-live-dot ${connected ? "online" : ""}`}>
        <i />
        {connected ? t("即時連線") : t("等待連線")}
      </span>
      <div className="composer-options">
        <label>
          <input
            type="checkbox"
            checked={preferences.show_original}
            onChange={(event) =>
              onPreferencesChange({ show_original: event.target.checked })
            }
          />
          {t("原文")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={preferences.show_translation}
            onChange={(event) =>
              onPreferencesChange({ show_translation: event.target.checked })
            }
          />
          {t("翻譯")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={preferences.show_provisional}
            onChange={(event) =>
              onPreferencesChange({ show_provisional: event.target.checked })
            }
          />
          {t("即時字幕")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={preferences.auto_scroll}
            onChange={(event) =>
              onPreferencesChange({ auto_scroll: event.target.checked })
            }
          />
          {t("自動捲動")}
        </label>
      </div>
    </footer>
  );
}
