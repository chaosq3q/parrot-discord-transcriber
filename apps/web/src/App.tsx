import { useEffect, useMemo, useState } from "react";
import { Activity, Archive, AudioLines, Expand, LogOut, Radio, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { api } from "./api";
import { Dashboard } from "./pages/Dashboard";
import { History } from "./pages/History";
import { Focus } from "./pages/Focus";
import { Login } from "./pages/Login";
import { Privacy } from "./pages/Privacy";
import { Recordings } from "./pages/Recordings";
import { Room } from "./pages/Room";
import type { Role } from "./types";
import { UiLanguageSwitch, useI18n } from "./i18n";

const nav = [
  { path: "/room", label: "字幕房", icon: AudioLines }, { path: "/focus", label: "大字模式", icon: Expand },
  { path: "/dashboard", label: "控制台", icon: Activity }, { path: "/recordings", label: "錄音軌", icon: SlidersHorizontal },
  { path: "/history", label: "歷史", icon: Archive }, { path: "/privacy", label: "私隱", icon: ShieldCheck }
] as const;

export default function App() {
  const { t } = useI18n();
  const [role, setRole] = useState<Role | null>(null);
  const [checking, setChecking] = useState(true);
  const [path, setPath] = useState(location.pathname === "/" ? "/room" : location.pathname);

  useEffect(() => {
    api<{ role: Role }>("/api/auth/me")
      .then((me) => setRole(me.role))
      .catch(() => setRole(null))
      .finally(() => setChecking(false));
    const pop = () => setPath(location.pathname);
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);

  const page = useMemo(() => {
    if (path === "/dashboard") return <Dashboard role={role!} />;
    if (path === "/focus") return <Focus />;
    if (path === "/history") return <History role={role!} />;
    if (path === "/recordings") return <Recordings role={role!} />;
    if (path === "/privacy") return <Privacy role={role!} />;
    return <Room role={role!} />;
  }, [path, role]);

  function navigate(next: string) {
    history.pushState({}, "", next);
    setPath(next);
  }

  if (checking) return <div className="boot-screen"><Radio /> {t("正在接通 Parrot…")}</div>;
  if (!role) return <Login onLogin={setRole} />;

  return (
    <div className="app-shell">
      <aside className="rail">
        <button className="brand" onClick={() => navigate("/room")} aria-label={t("Parrot 主頁")}>
          <span className="brand-mark"><Radio size={21} /></span>
          <span><b>Echo</b>Lingo</span>
        </button>
        <nav>
          {nav.map(({ path: itemPath, label, icon: Icon }) => (
            <button
              key={itemPath}
              className={path === itemPath ? "active" : ""}
              onClick={() => navigate(itemPath)}
            >
              <Icon size={19} /><span>{t(label)}</span>
            </button>
          ))}
        </nav>
        <div className="rail-foot">
          <UiLanguageSwitch compact />
          <span className="local-badge"><i /> {t("本機運作")}</span>
          <button
            onClick={() => api("/api/auth/logout", { method: "POST" }).then(() => setRole(null))}
          >
            <LogOut size={17} /> {t("登出")}
          </button>
        </div>
      </aside>
      <div className="mobile-locale-switch">
        <UiLanguageSwitch compact />
      </div>
      <main>{page}</main>
    </div>
  );
}
