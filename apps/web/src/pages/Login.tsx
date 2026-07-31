import { FormEvent, useState } from "react";
import { ArrowRight, Radio, Shield } from "lucide-react";
import { api } from "../api";
import type { Role } from "../types";
import { localizedError, UiLanguageSwitch, useI18n } from "../i18n";

export function Login({ onLogin }: { onLogin: (role: Role) => void }) {
  const { t } = useI18n();
  const [role, setRole] = useState<Role>("viewer");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ code, role })
      });
      onLogin(role);
    } catch (err) {
      setError(localizedError(err, t, "登入失敗"));
    }
  }

  return (
    <div className="login-page">
      <div className="signal-field" aria-hidden="true"><i /><i /><i /><i /></div>
      <section className="login-copy">
        <UiLanguageSwitch />
        <span className="eyebrow"><Radio size={14} /> {t("本機語音智能")}</span>
        <p>{t("Discord 語音，轉成屬於每個人的即時字幕。所有模型和資料都留在你的電腦。")}</p>
        <div className="privacy-stamp"><Shield size={18} /> {t("只在啟用時保存原始錄音")}</div>
      </section>
      <form className="login-card" onSubmit={submit}>
        <div>
          <span className="card-number">01 / {t("存取")}</span>
          <h2>{t("進入 Parrot")}</h2>
          <p>{t("使用由管理員提供的本機存取碼。")}</p>
        </div>
        <div className="role-switch">
          <button type="button" className={role === "viewer" ? "selected" : ""} onClick={() => setRole("viewer")}>{t("觀看者")}</button>
          <button type="button" className={role === "admin" ? "selected" : ""} onClick={() => setRole("admin")}>{t("管理員")}</button>
        </div>
        <label>
          {t("存取碼")}
          <input
            autoFocus
            type="password"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="••••••••••••"
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="primary-action" type="submit">{t("連線")} <ArrowRight size={18} /></button>
      </form>
    </div>
  );
}
