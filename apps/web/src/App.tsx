import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { LiveIcon, HistoryIcon, SettingsIcon } from "./NavigationIcons";
import { api } from "./api";
import { Dashboard } from "./pages/Dashboard";
import { History } from "./pages/History";
import { Login } from "./pages/Login";
import { Room } from "./pages/Room";
import type { Role } from "./types";
import { useI18n } from "./i18n";

const nav = [
  { path: "/room", label: "Live", icon: LiveIcon },
  { path: "/history", label: "History", icon: HistoryIcon },
  { path: "/dashboard", label: "Settings", icon: SettingsIcon },
];

export default function App() {
  const { t } = useI18n();
  const [role, setRole] = useState<Role | null>(null);
  const [checking, setChecking] = useState(true);
  const [route, setRoute] = useState(location.pathname + location.search);
  const path = route.split("?")[0];

  useEffect(() => {
    api<{ role: Role }>("/api/auth/me")
      .then((me) => setRole(me.role))
      .catch(() => setRole(null))
      .finally(() => setChecking(false));
    const pop = () => setRoute(location.pathname + location.search);
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);

  const section =
    path === "/recordings" || path === "/history"
      ? "/history"
      : path === "/dashboard" || path === "/privacy"
        ? "/dashboard"
        : "/room";

  function navigate(next: string) {
    if (next === route) return;
    history.pushState({}, "", next);
    setRoute(next);
  }

  if (checking)
    return (
      <div className="boot-screen">
        <img className="brand-mark" src="/parrot.svg" alt="" /> {t("正在接通 Parrot…")}
      </div>
    );
  if (!role) return <Login onLogin={setRole} />;

  return (
    <div className="app-shell">
      <aside className="rail">
        <button className="brand" onClick={() => navigate("/room")} aria-label={t("Parrot 主頁")}>
          <img className="brand-mark" src="/parrot.svg" alt="" />
        </button>
        <nav>
          {nav.map(({ path: itemPath, label, icon: Icon }) => (
            <button
              key={itemPath}
              aria-current={section === itemPath ? "page" : undefined}
              title={label}
              className={section === itemPath ? "active" : ""}
              onClick={() => navigate(itemPath)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="rail-foot">
          <button
            aria-label={t("登出")}
            title={t("登出")}
            onClick={() => api("/api/auth/logout", { method: "POST" }).then(() => setRole(null))}
          >
            <LogOut size={19} />
          </button>
        </div>
      </aside>
      <main>
        {section === "/dashboard" ? (
          <Dashboard role={role} key={path} />
        ) : section === "/history" ? (
          <History role={role} key={route} />
        ) : (
          <Room role={role} focus={path === "/focus"} navigate={navigate} />
        )}
      </main>
    </div>
  );
}
