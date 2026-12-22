import { useEffect, useState } from "react";
import { api } from "../api";
import type { Role, Speaker } from "../types";
import { useI18n } from "../i18n";

export function Privacy({ role }: { role: Role }) {
  const { t } = useI18n();
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  useEffect(() => {
    api<Speaker[]>("/api/speakers").then(setSpeakers);
  }, []);
  async function toggle(speaker: Speaker) {
    await api(`/api/speakers/${speaker.id}/privacy`, {
      method: "PUT",
      body: JSON.stringify({ transcription_opt_out: !speaker.transcription_opt_out }),
    });
    setSpeakers((all) =>
      all.map((s) => (s.id === speaker.id ? { ...s, transcription_opt_out: !s.transcription_opt_out } : s)),
    );
  }
  return (
    <div className="content-page privacy-page">
      <section className="speaker-privacy panel">
        <h2>{t("成員轉錄權限")}</h2>
        {speakers.map((speaker) => (
          <div key={speaker.id}>
            <span className="mini-avatar">{speaker.display_name[0]}</span>
            <strong>{speaker.display_name}</strong>
            <small>{speaker.transcription_opt_out ? t("不收音、不轉錄") : t("允許轉錄")}</small>
            {role === "admin" && (
              <button
                role="switch"
                aria-checked={!speaker.transcription_opt_out}
                aria-label={`Transcribe ${speaker.display_name}`}
                className={speaker.transcription_opt_out ? "off" : ""}
                onClick={() => toggle(speaker)}
              >
                <i />
              </button>
            )}
          </div>
        ))}
        {!speakers.length && <p className="panel-hint">{t("成員首次被 Discord Bot 看見後會出現在這裏。")}</p>}
      </section>
      <details className="panel privacy-info">
        <summary>Data and retention</summary>
        <p>
          Whisper and Personal Qwen process audio locally. OpenAI transcription sends audio to OpenAI even
          when recording is off.
        </p>
        <p>
          Cloud translation sends captions to the selected provider. Generating summaries or action items
          sends final captions to OpenAI.
        </p>
        <p>Recording is optional per session. Completed sessions are deleted after 30 days by default.</p>
      </details>
    </div>
  );
}
