import { FormEvent, useState } from "react";
import { ArrowRight } from "lucide-react";
import { api } from "../api";
import type { Role } from "../types";
import { localizedError, useI18n } from "../i18n";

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
        body: JSON.stringify({ code, role }),
      });
      onLogin(role);
    } catch (err) {
      setError(localizedError(err, t, "登入失敗"));
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div>
          <img className="brand-mark" src="/parrot.svg" alt="" />
          <h2>{t("進入 Parrot")}</h2>
        </div>
        <div className="role-switch">
          <button
            type="button"
            aria-pressed={role === "viewer"}
            className={role === "viewer" ? "selected" : ""}
            onClick={() => setRole("viewer")}
          >
            {t("觀看者")}
          </button>
          <button
            type="button"
            aria-pressed={role === "admin"}
            className={role === "admin" ? "selected" : ""}
            onClick={() => setRole("admin")}
          >
            {t("管理員")}
          </button>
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
        <button className="primary-action" type="submit">
          {t("連線")} <ArrowRight size={18} />
        </button>
      </form>
    </div>
  );
}
