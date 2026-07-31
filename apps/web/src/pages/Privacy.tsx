import { useEffect, useState } from "react";
import { HardDrive, MicOff, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "../api";
import type { Role, Speaker } from "../types";
import { useI18n } from "../i18n";

export function Privacy({ role }: { role: Role }) {
  const { t } = useI18n();
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  useEffect(() => { api<Speaker[]>("/api/speakers").then(setSpeakers); }, []);
  async function toggle(speaker: Speaker) {
    await api(`/api/speakers/${speaker.id}/privacy`, { method: "PUT", body: JSON.stringify({ transcription_opt_out: !speaker.transcription_opt_out }) });
    setSpeakers((all) => all.map((s) => s.id === speaker.id ? { ...s, transcription_opt_out: !s.transcription_opt_out } : s));
  }
  return (
    <div className="content-page privacy-page">
      <header className="page-header"><div><span className="eyebrow"><ShieldCheck size={13} /> {t("私隱由你決定")}</span><h1>{t("私隱控制")}</h1><p>{t("逐字稿留在這部電腦；逐段錄音只按目前 session 嘅明確設定保存。")}</p></div></header>
      <section className="privacy-principles">
        <article><MicOff /><h2>{t("每次 Session 選擇")}</h2><p>{t("管理員可在控制台開關逐段錄音。關閉時，Discord PCM 完成轉錄後即從記憶體移除。")}</p></article>
        <article><HardDrive /><h2>{t("本機資料")}</h2><p>{t("SQLite、日誌同 Whisper 留喺 Windows 主機；只有揀選雲端翻譯服務時，字幕文字先會傳送到該服務。")}</p></article>
        <article><Trash2 /><h2>{t("30 日期限")}</h2><p>{t("已停止的 session 預設在 30 日後自動清理，亦可由管理員提前刪除。")}</p></article>
      </section>
      <section className="speaker-privacy panel">
        <span className="panel-label">{t("Speaker 排除")}</span>
        <h2>{t("成員轉錄權限")}</h2>
        {speakers.map((speaker) => <div key={speaker.id}><span className="mini-avatar">{speaker.display_name[0]}</span><strong>{speaker.display_name}</strong><small>{speaker.transcription_opt_out ? t("不收音、不轉錄") : t("允許轉錄")}</small>{role === "admin" && <button className={speaker.transcription_opt_out ? "off" : ""} onClick={() => toggle(speaker)}><i /></button>}</div>)}
        {!speakers.length && <p className="panel-hint">{t("成員首次被 Discord Bot 看見後會出現在這裏。")}</p>}
      </section>
    </div>
  );
}
