import { useEffect, useState } from "react";
import { Headphones, Mic, Play, Settings } from "lucide-react";
import { api, getSessions } from "../api";
import { localizedError, useI18n } from "../i18n";
import type { DashboardData, Role, Session } from "../types";

type Guild = { id: string; name: string };
type Channel = { id: string; name: string; member_count: number };

export function JoinChannel({
  role,
  live,
  onStart,
}: {
  role: Role;
  live: DashboardData;
  onStart: (session: Session) => void;
}) {
  const { t } = useI18n();
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [guildId, setGuildId] = useState("");
  const [channelId, setChannelId] = useState("");
  const [recordingEnabled, setRecordingEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (role !== "admin" || !live.bot_connected) return;
    Promise.all([api<Guild[]>("/api/discord/guilds"), getSessions()])
      .then(([servers, sessions]) => {
        setGuilds(servers);
        const last = sessions[0];
        if (last && servers.some((g) => g.id === last.guild_id)) {
          setGuildId(last.guild_id);
          setChannelId(last.voice_channel_id);
        } else if (servers.length === 1) setGuildId(servers[0].id);
      })
      .catch(() => setError("Could not load Discord servers."))
      .finally(() => setLoading(false));
  }, [role, live.bot_connected]);

  useEffect(() => {
    if (!guildId) return;
    let cancelled = false;
    setError("");
    api<Channel[]>(`/api/discord/guilds/${guildId}/voice-channels`)
      .then((items) => {
        if (cancelled) return;
        setChannels(items);
        setChannelId((id) => (items.some((c) => c.id === id) ? id : items.length === 1 ? items[0].id : ""));
        if (!items.length) setError("No accessible voice channels.");
      })
      .catch(() => {
        if (!cancelled) setError("Could not load voice channels.");
      });
    return () => {
      cancelled = true;
    };
  }, [guildId]);

  async function start() {
    const guild = guilds.find((item) => item.id === guildId);
    const channel = channels.find((item) => item.id === channelId);
    if (!guild || !channel) return;
    setBusy(true);
    setError("");
    try {
      onStart(
        await api<Session>("/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            guild_id: guild.id,
            guild_name: guild.name,
            voice_channel_id: channel.id,
            voice_channel_name: channel.name,
            recording_enabled: recordingEnabled,
          }),
        }),
      );
    } catch (err) {
      setError(localizedError(err, t, "無法開始"));
      setBusy(false);
    }
  }

  return (
    <div className="join-area">
      <section className="join-card panel">
        <span className="join-mark">
          <Headphones size={25} />
        </span>
        {role !== "admin" ? (
          <h2>Waiting for the host</h2>
        ) : !live.bot_connected ? (
          <>
            <h2>Connect Discord</h2>
            <a className="primary-action" href="/dashboard#discord">
              <Settings size={16} /> Discord settings
            </a>
          </>
        ) : (
          <>
            <h2>Start live captions</h2>
            <div className="field-row">
              <label>
                {t("伺服器")}
                <select
                  value={guildId}
                  onChange={(e) => {
                    setGuildId(e.target.value);
                    setChannelId("");
                    setChannels([]);
                  }}
                >
                  <option value="">{t("選擇伺服器")}</option>
                  {guilds.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("語音頻道")}
                <select
                  disabled={!channels.length}
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                >
                  <option value="">{t("選擇頻道")}</option>
                  {channels.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.member_count} {t("人")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="recording-policy preflight">
              <input
                type="checkbox"
                checked={recordingEnabled}
                onChange={(event) => setRecordingEnabled(event.target.checked)}
              />
              <span>
                <Mic size={15} />
                <b>Record audio</b>
              </span>
            </label>

            {!loading && !guilds.length && (
              <p className="panel-hint">
                {t("Bot 未加入任何伺服器，請先用 Discord OAuth 邀請連結安裝 Bot。")}
              </p>
            )}
            {live.transcription_provider === "openai" && (
              <p>Audio goes to OpenAI even when recording is off.</p>
            )}
            {live.translation_provider !== "lm_studio" && (
              <p>Translation sends text to {live.translation_provider_label}.</p>
            )}
            <button
              className="primary-action"
              disabled={!channels.length || !channelId || busy}
              onClick={start}
            >
              <Play size={16} /> {busy ? "Joining…" : "Join and start"}
            </button>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
