import { useEffect, useState } from "react";
import { Activity, Archive, ArrowDownToLine, ArrowUpFromLine, BarChart3, Bot, Braces, CheckCircle2, Cloud, Cpu, Download, ExternalLink, Gauge, HardDrive, KeyRound, Languages, LoaderCircle, Mic, Play, RefreshCw, Save, ShieldCheck, Square, Thermometer, Timer, Trash2, Unplug, X, Zap } from "lucide-react";
import { api } from "../api";
import type { DashboardData, DiscordConfig, ModelConfig, Role, WhisperModelId } from "../types";
import { localizedError, useI18n, type TranslationKey, type UiLocale } from "../i18n";

type Guild = { id: string; name: string };
type Channel = { id: string; name: string; member_count: number };

export function Dashboard({ role }: { role: Role }) {
  const { locale, t } = useI18n();
  const [data, setData] = useState<DashboardData | null>(null);
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [guildId, setGuildId] = useState("");
  const [channelId, setChannelId] = useState("");
  const [discordConfig, setDiscordConfig] = useState<DiscordConfig | null>(null);
  const [token, setToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [recordingEnabled, setRecordingEnabled] = useState(false);
  const [showStopChoices, setShowStopChoices] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const [modelConfig, setModelConfig] = useState<ModelConfig | null>(null);
  const [whisperModel, setWhisperModel] = useState<WhisperModelId>("large-v3");
  const [whisperEnabled, setWhisperEnabled] = useState(false);
  const [translationProvider, setTranslationProvider] =
    useState<"azure" | "google" | "lm_studio">("lm_studio");
  const [azureKey, setAzureKey] = useState("");
  const [azureRegion, setAzureRegion] = useState("eastasia");
  const [googleKey, setGoogleKey] = useState("");
  const [lmStudioUrl, setLmStudioUrl] = useState("http://127.0.0.1:1234");
  const [lmStudioModel, setLmStudioModel] = useState("qwen3.5-2b");
  const [savingModels, setSavingModels] = useState(false);
  const [modelNotice, setModelNotice] = useState("");

  async function refresh() {
    setData(await api<DashboardData>("/api/dashboard"));
  }

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    if (role === "admin") {
      api<DiscordConfig>("/api/config/discord").then(setDiscordConfig);
      api<Guild[]>("/api/discord/guilds").then(setGuilds);
      api<ModelConfig>("/api/config/models").then(applyModelConfig);
    }
    return () => clearInterval(timer);
  }, [role]);

  function applyModelConfig(config: ModelConfig) {
    setModelConfig(config);
    setWhisperModel(config.whisper_model);
    setWhisperEnabled(config.whisper_enabled);
    setTranslationProvider(config.translation_provider);
    setAzureRegion(config.azure_translator_region);
    setLmStudioUrl(config.lm_studio_url);
    setLmStudioModel(config.lm_studio_model);
    setAzureKey("");
    setGoogleKey("");
  }

  useEffect(() => {
    if (!modelConfig?.whisper_models.some((model) => model.install_status === "downloading")) return;
    const timer = setInterval(() => {
      api<ModelConfig>("/api/config/models").then(setModelConfig).catch(() => undefined);
    }, 1500);
    return () => clearInterval(timer);
  }, [modelConfig?.whisper_models.map((model) => model.install_status).join("|")]);

  useEffect(() => {
    if (!guildId) return;
    api<Channel[]>(`/api/discord/guilds/${guildId}/voice-channels`).then(setChannels);
  }, [guildId]);

  async function start() {
    const guild = guilds.find((item) => item.id === guildId);
    const channel = channels.find((item) => item.id === channelId);
    if (!guild || !channel) return;
    setError("");
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          guild_id: guild.id, guild_name: guild.name,
          voice_channel_id: channel.id, voice_channel_name: channel.name,
          recording_enabled: recordingEnabled
        })
      });
      refresh();
    } catch (err) {
      setError(localizedError(err, t, "無法開始"));
    }
  }

  async function stop(saveToHistory: boolean) {
    if (!data?.active_session) return;
    setStopping(true);
    setError("");
    try {
      await api(`/api/sessions/${data.active_session.id}/stop`, {
        method: "POST",
        body: JSON.stringify({ save_to_history: saveToHistory }),
      });
      setShowStopChoices(false);
      await refresh();
    } catch (err) {
      setError(localizedError(err, t, "無法停止 session"));
    } finally {
      setStopping(false);
    }
  }

  async function toggleActiveRecording(enabled: boolean) {
    if (!data?.active_session) return;
    await api(`/api/sessions/${data.active_session.id}/recording`, {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    });
    await refresh();
  }

  async function configureBot() {
    setError("");
    setSavingToken(true);
    try {
      const configured = await api<DiscordConfig>("/api/config/discord", {
        method: "PUT",
        body: JSON.stringify({ token })
      });
      setDiscordConfig(configured);
      setToken("");
      setGuilds(await api<Guild[]>("/api/discord/guilds"));
      await refresh();
    } catch (err) {
      setError(localizedError(err, t, "無法連接 Discord"));
    } finally {
      setSavingToken(false);
    }
  }

  async function removeBot() {
    const cleared = await api<DiscordConfig>("/api/config/discord", { method: "DELETE" });
    setDiscordConfig(cleared);
    setGuilds([]);
    setChannels([]);
    setGuildId("");
    setChannelId("");
    await refresh();
  }

  async function saveModels() {
    if (!modelConfig) return;
    setSavingModels(true);
    setModelNotice("");
    setError("");
    try {
      const updated = await api<ModelConfig>("/api/config/models", {
        method: "PUT",
        body: JSON.stringify({
          whisper_model: whisperModel,
          whisper_enabled: whisperEnabled,
          translation_provider: translationProvider,
          azure_translator_key: azureKey || null,
          azure_translator_region: azureRegion,
          google_translate_api_key: googleKey || null,
          lm_studio_url: lmStudioUrl,
          lm_studio_model: lmStudioModel,
        }),
      });
      applyModelConfig(updated);
      setModelNotice(t("設定已驗證及保存。新翻譯工作會使用所選 provider。"));
      await refresh();
    } catch (err) {
      setError(localizedError(err, t, "未能保存模型設定"));
    } finally {
      setSavingModels(false);
    }
  }

  async function downloadWhisperModel(modelId: WhisperModelId) {
    setModelNotice(t("模型下載已開始。請保持 Parrot 開啟。"));
    setError("");
    try {
      await api(`/api/config/models/${modelId}/download`, { method: "POST" });
      setModelConfig(await api<ModelConfig>("/api/config/models"));
    } catch (err) {
      setError(localizedError(err, t, "無法下載 Whisper 模型"));
    }
  }

  if (!data) return <div className="page-state">{t("正在讀取系統訊號…")}</div>;
  const gpuPercent = data.gpu.used_vram_mb && data.gpu.total_vram_mb
    ? Math.round(data.gpu.used_vram_mb / data.gpu.total_vram_mb * 100) : 0;

  return (
    <div className="dashboard-page">
      <header className="page-header">
        <div>
          <span className="eyebrow"><Activity size={13} /> {t("系統控制台")}</span>
          <h1>{t("控制台")}</h1>
          <p>{t("一眼看清所有聲音、模型與資源。")}</p>
        </div>
        <button className="outline-action" onClick={refresh}><RefreshCw size={16} /> {t("更新")}</button>
      </header>

      <section className="status-ribbon">
        <Status icon={Bot} label="Discord Bot" value={data.bot_connected ? t("已連線") : t("未啟用")} good={data.bot_connected} />
        <Status icon={Activity} label="Whisper" value={data.whisper_ready ? data.whisper_model : (data.whisper_enabled ? t("載入失敗") : t("待啟用"))} good={data.whisper_ready} />
        <Status icon={Languages} label={t("翻譯引擎")} value={data.translation_ready ? providerName(data.translation_provider, locale) : `${providerName(data.translation_provider, locale)} ${t("未連線")}`} good={data.translation_ready} />
        <Status icon={Gauge} label={t("運作時間")} value={formatDuration(data.uptime_seconds, locale)} good />
      </section>

      <div className="dashboard-grid">
        <section className="control-panel panel">
          <span className="panel-label">01 / {t("Discord 頻道")}</span>
          <h2>{data.active_session ? t("字幕進行中") : t("開始新字幕")}</h2>
          {role === "admin" && !discordConfig?.connected && (
            <div className="token-console">
              <div className="token-heading">
                <span><KeyRound size={17} /></span>
                <div>
                  <strong>{t("連接 Discord Bot")}</strong>
                  <small>{t("Token 只會提交到本機後端，保存後畫面不會再顯示。")}</small>
                </div>
              </div>
              <label>
                {t("Bot Token")}
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder={t("貼上 Discord Bot Token")}
                />
              </label>
              <button
                className="token-action"
                disabled={token.trim().length < 20 || savingToken}
                onClick={configureBot}
              >
                <ShieldCheck size={16} />
                {savingToken ? t("驗證及連線中…") : t("安全保存並連線")}
              </button>
            </div>
          )}
          {role === "admin" && discordConfig?.connected && !data.active_session && (
            <div className="bot-connected-strip">
              <span><i /><Bot size={16} /></span>
              <div><strong>{discordConfig.bot_name}</strong><small>{t("已連接 · {count} 個伺服器", { count: discordConfig.guild_count })}</small></div>
              <button title={t("移除 Discord Token")} onClick={removeBot}><Unplug size={15} /></button>
            </div>
          )}
          {data.active_session ? (
            <>
              <div className="active-channel">
                <span className="live-orb" />
                <div>
                  <strong>{data.active_session.voice_channel_name}</strong>
                  <small>
                    {data.active_session.guild_name} ·{" "}
                    {data.active_session.recording_count} {t("段錄音")}
                  </small>
                </div>
                {role === "admin" && (
                  <button
                    className="danger-action"
                    onClick={() => setShowStopChoices(true)}
                  >
                    <Square size={15} /> {t("停止")}
                  </button>
                )}
              </div>
              {role === "admin" && (
                <label className="recording-policy">
                  <input
                    type="checkbox"
                    checked={data.active_session.recording_enabled}
                    onChange={(event) =>
                      toggleActiveRecording(event.target.checked)
                    }
                  />
                  <span>
                    <Mic size={15} />
                    <b>{t("保存逐段錄音")}</b>
                    <small>{t("Final 後編成 Opus，與 History 一齊管理")}</small>
                  </span>
                </label>
              )}
              {showStopChoices && (
                <div className="stop-choice-panel">
                  <button
                    className="stop-choice-close"
                    onClick={() => setShowStopChoices(false)}
                    disabled={stopping}
                  >
                    <X size={15} />
                  </button>
                  <strong>{t("停止字幕並退出 Discord 頻道")}</strong>
                  <p>{t("系統會先完成最後一段 Whisper，再安全離開語音頻道。")}</p>
                  <div>
                    <button disabled={stopping} onClick={() => stop(true)}>
                      <Archive size={15} />
                      {stopping ? t("正在完成…") : t("保存到 History")}
                    </button>
                    <button
                      className="discard-session"
                      disabled={stopping}
                      onClick={() => stop(false)}
                    >
                      <Trash2 size={15} /> {t("停止並刪除今次記錄")}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : role === "admin" && discordConfig?.connected ? (
            <>
              <div className="field-row">
                <label>{t("伺服器")}<select value={guildId} onChange={(e) => setGuildId(e.target.value)}><option value="">{t("選擇伺服器")}</option>{guilds.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
                <label>{t("語音頻道")}<select value={channelId} onChange={(e) => setChannelId(e.target.value)}><option value="">{t("選擇頻道")}</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.member_count} {t("人")}</option>)}</select></label>
              </div>
              <label className="recording-policy preflight">
                <input
                  type="checkbox"
                  checked={recordingEnabled}
                  onChange={(event) => setRecordingEnabled(event.target.checked)}
                />
                <span>
                  <Mic size={15} />
                  <b>{t("保存逐段錄音")}</b>
                  <small>{t("每段 final 字幕可在聊天室及 History 播放")}</small>
                </span>
              </label>
              <button className="primary-action" disabled={!channelId} onClick={start}><Play size={17} /> {t("加入並開始")}</button>
              {!guilds.length && <p className="panel-hint">{t("Bot 未加入任何伺服器，請先用 Discord OAuth 邀請連結安裝 Bot。")}</p>}
            </>
          ) : role !== "admin" ? <p className="panel-hint">{t("只有管理員可以開始 Discord 字幕。")}</p> : null}
          {error && <p className="form-error">{error}</p>}
        </section>

        <section className="gpu-panel panel">
          <span className="panel-label">02 / {t("GPU 記憶體")}</span>
          <div className="panel-title-row"><h2>{data.gpu.name || t("未偵測 GPU")}</h2><span>{gpuPercent}%</span></div>
          <div className="meter"><i style={{ width: `${gpuPercent}%` }} /></div>
          <div className="metric-triplet">
            <Metric label={t("已用")} value={data.gpu.used_vram_mb ? `${(data.gpu.used_vram_mb/1024).toFixed(1)} GB` : "—"} />
            <Metric label={t("可用")} value={data.gpu.free_vram_mb ? `${(data.gpu.free_vram_mb/1024).toFixed(1)} GB` : "—"} />
            <Metric label={t("溫度")} value={data.gpu.temperature_c ? `${data.gpu.temperature_c}°C` : "—"} />
          </div>
        </section>

        <section className="queue-panel panel">
          <span className="panel-label">03 / {t("即時隊列")}</span>
          <div className="queue-row"><span>{t("轉錄")}</span><b>{data.transcription_queue}</b><div><i style={{ width: `${Math.min(data.transcription_queue * 10, 100)}%` }} /></div></div>
          <div className="queue-row"><span>{t("翻譯")}</span><b>{data.translation_queue}</b><div><i style={{ width: `${Math.min(data.translation_queue * 10, 100)}%` }} /></div></div>
          <div className="queue-row"><span>{t("收音中")}</span><b>{data.audio_buffer_count}</b><div><i style={{ width: `${Math.min(data.audio_buffer_count * 25, 100)}%` }} /></div></div>
          <div className="queue-row"><span>{t("開放訊息")}</span><b>{data.open_segment_count}</b><div><i style={{ width: `${Math.min(data.open_segment_count * 25, 100)}%` }} /></div></div>
          <p className="panel-hint">{t("轉錄永遠優先。GPU 壓力高時，翻譯會自動等候。")}</p>
        </section>

        <section className="system-panel panel">
          <span className="panel-label">04 / {t("主機")}</span>
          <div className="host-metrics">
            <Metric label="CPU" value={`${data.cpu_percent}%`} icon={Cpu} />
            <Metric label="RAM" value={`${data.ram_percent}%`} icon={Gauge} />
            <Metric label="GPU" value={`${data.gpu.utilization_percent ?? 0}%`} icon={Activity} />
            <Metric label="TEMP" value={`${data.gpu.temperature_c ?? "—"}°`} icon={Thermometer} />
          </div>
        </section>

        {role === "admin" && modelConfig && (
          <section className="model-control-panel panel">
            <div className="model-panel-heading">
              <div>
                <span className="panel-label">05 / {t("語言引擎")}</span>
                <h2>{t("模型與翻譯服務")}</h2>
                <p>{t("Whisper 管轉錄；翻譯可以獨立切換雲端 NMT 或本機 LLM。")}</p>
              </div>
              <span className="language-memory-badge">
                <CheckCircle2 size={15} /> {t("粵語／普通話／英文分開記錄")}
              </span>
            </div>

            <div className="engine-config-grid">
              <div className="whisper-config">
                <div className="engine-title">
                  <span><Mic size={18} /></span>
                  <div><b>{t("Whisper 轉錄模型")}</b><small>{t("切換模型前需要先停止語音 session")}</small></div>
                  <label className="engine-toggle">
                    <input
                      type="checkbox"
                      checked={whisperEnabled}
                      disabled={Boolean(data.active_session)}
                      onChange={(event) => setWhisperEnabled(event.target.checked)}
                    />
                    <span>{whisperEnabled ? t("已啟用") : t("未啟用")}</span>
                  </label>
                </div>
                <div className="model-choice-grid">
                  {modelConfig.whisper_models.map((option) => (
                    <button
                      key={option.value}
                      className={whisperModel === option.value ? "selected" : ""}
                      onClick={() => setWhisperModel(option.value)}
                      disabled={Boolean(data.active_session) || !option.available}
                      title={!option.available ? t("搵唔到本機模型檔案") : undefined}
                    >
                      {option.value === "turbo" ? (
                        <Zap size={17} />
                      ) : option.value === "cantonese-turbo-local" ? (
                        <Languages size={17} />
                      ) : (
                        <Gauge size={17} />
                      )}
                      <span>
                        <b>{whisperModelLabel(option.value, option.label, locale)}</b>
                        <small>
                          {option.available
                            ? `${whisperModelDescription(option.value, option.description, t)} · ${t("已安裝")}`
                            : t("未安裝")}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
                {!whisperEnabled && (
                  <div className="engine-setup-notice warning">
                    <b>{t("Whisper 目前未啟用")}</b>
                    <span>{t("先下載模型，再開啟上方選項並按驗證及保存。")}</span>
                  </div>
                )}
                <div className="model-install-list">
                  {modelConfig.whisper_models.map((option) => (
                    <div className="model-install-row" key={`install-${option.value}`}>
                      <div>
                        <b>{whisperModelLabel(option.value, option.label, locale)}</b>
                        <span className={`install-state ${option.install_status}`}>
                          {option.install_status === "installed"
                            ? t("已安裝，可以使用")
                            : option.install_status === "downloading"
                              ? t("下載中…")
                              : option.install_status === "failed"
                                ? t("下載失敗，請重試")
                                : t("尚未安裝")}
                        </span>
                      </div>
                      <div className="model-install-actions">
                        <a href={option.upstream_url} target="_blank" rel="noreferrer" title={t("查看模型來源")}>
                          <ExternalLink size={14} />
                        </a>
                        {!option.installed && (
                          <button
                            type="button"
                            onClick={() => downloadWhisperModel(option.value)}
                            disabled={Boolean(data.active_session) || option.install_status === "downloading"}
                          >
                            {option.install_status === "downloading"
                              ? <LoaderCircle className="spin" size={14} />
                              : <Download size={14} />}
                            {option.install_status === "downloading" ? t("下載中…") : t("下載")}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="language-memory-explainer">
                  <Languages size={18} />
                  <div>
                    <b>{t("Speaker 語言記憶已啟用")}</b>
                    <small>{t("本機 JSON 只保存 Discord user ID 同 yue／zh／en 次數，不保存字幕。")}</small>
                  </div>
                </div>
              </div>

              <div className="translation-config">
                <div className="engine-title">
                  <span><Languages size={18} /></span>
                  <div><b>{t("即時翻譯 Provider")}</b><small>{t("三個模式只會啟用其中一個")}</small></div>
                </div>
                <div className="provider-tabs">
                  <button className={translationProvider === "azure" ? "selected" : ""} onClick={() => setTranslationProvider("azure")}><Cloud size={15} /> Azure</button>
                  <button className={translationProvider === "google" ? "selected" : ""} onClick={() => setTranslationProvider("google")}><Cloud size={15} /> Google</button>
                  <button className={translationProvider === "lm_studio" ? "selected" : ""} onClick={() => setTranslationProvider("lm_studio")}><HardDrive size={15} /> {t("本機 LLM")}</button>
                </div>

                {translationProvider === "azure" && (
                  <div className="provider-fields">
                    <label>{t("Azure API Key")}<input type="password" autoComplete="off" value={azureKey} onChange={(event) => setAzureKey(event.target.value)} placeholder={modelConfig.azure_key_configured ? t("已保存；留空代表沿用") : t("貼上 Azure Translator key")} /></label>
                    <label>{t("資源區域")}<input value={azureRegion} onChange={(event) => setAzureRegion(event.target.value)} placeholder="eastasia" /></label>
                    <p><i className={modelConfig.azure_key_configured ? "ready" : ""} /> {modelConfig.azure_key_configured ? t("API key 已配置") : t("未配置 API key")}</p>
                    {!modelConfig.azure_key_configured && <ProviderSetupNotice text={t("請輸入 Azure Translator key 及資源區域，再按驗證並保存。")} />}
                  </div>
                )}
                {translationProvider === "google" && (
                  <div className="provider-fields">
                    <label>{t("Google Translate API Key")}<input type="password" autoComplete="off" value={googleKey} onChange={(event) => setGoogleKey(event.target.value)} placeholder={modelConfig.google_key_configured ? t("已保存；留空代表沿用") : t("貼上 Google Cloud API key")} /></label>
                    <p><i className={modelConfig.google_key_configured ? "ready" : ""} /> {modelConfig.google_key_configured ? t("API key 已配置") : t("未配置 API key")}</p>
                    {!modelConfig.google_key_configured && <ProviderSetupNotice text={t("請輸入 Google Cloud Translation API key，再按驗證並保存。")} />}
                  </div>
                )}
                {translationProvider === "lm_studio" && (
                  <div className="provider-fields">
                    <div className="provider-field-columns">
                      <label>{t("LM Studio 網址")}<input value={lmStudioUrl} onChange={(event) => setLmStudioUrl(event.target.value)} /></label>
                      <label>{t("模型 ID")}<input value={lmStudioModel} onChange={(event) => setLmStudioModel(event.target.value)} /></label>
                    </div>
                    <p>
                      <i className={modelConfig.translation_providers.find((item) => item.value === "lm_studio")?.status === "ready" ? "ready" : ""} />
                      {translationProviderStatus(modelConfig, "lm_studio", t)}
                    </p>
                    {modelConfig.translation_providers.find((item) => item.value === "lm_studio")?.status !== "ready" && (
                      <ProviderSetupNotice text={t("請先開啟 LM Studio Local Server、載入指定模型，再按驗證並保存。")} />
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="model-save-row">
              <span>{modelNotice}</span>
              <button className="primary-action" onClick={saveModels} disabled={savingModels}>
                <Save size={16} /> {savingModels ? t("驗證服務及載入模型中…") : t("驗證並保存設定")}
              </button>
            </div>
          </section>
        )}
      </div>

      {role === "admin" && (
        <section className="usage-ledger panel">
          <div className="usage-ledger-heading">
            <div>
              <span className="panel-label">06 / {t("API 用量")}</span>
              <h2>{t("API 用量帳本")}</h2>
              <p>{t("每次實際 outbound request 都有獨立紀錄；不保存字幕、prompt 或 API key。")}</p>
            </div>
            <span className={`ledger-write-state ${data.api_usage.write_failures ? "has-error" : ""}`}>
              <i />
              {data.api_usage.write_failures
                ? t("寫入重試 {count}", { count: data.api_usage.write_failures })
                : data.api_usage.pending_writes
                  ? t("{count} 筆等待寫入", { count: data.api_usage.pending_writes })
                  : t("所有紀錄已落盤")}
            </span>
          </div>

          <div className="usage-metric-grid">
            <UsageMetric
              icon={BarChart3}
              label={t("API 請求")}
              value={formatCount(data.api_usage.all_time.requests, locale)}
              detail={t("{count} 次成功", { count: formatCount(data.api_usage.all_time.successful_requests, locale) })}
            />
            <UsageMetric
              icon={ArrowUpFromLine}
              label={t("來源字元")}
              value={formatCount(data.api_usage.all_time.source_characters, locale)}
              detail={t("原始待翻譯字元")}
            />
            <UsageMetric
              icon={ArrowDownToLine}
              label={t("回應字元")}
              value={formatCount(data.api_usage.all_time.response_characters, locale)}
              detail={t("provider 翻譯輸出")}
            />
            <UsageMetric
              icon={Braces}
              label={t("模型 Token")}
              value={formatCount(data.api_usage.all_time.total_tokens, locale)}
              detail={`${formatCount(data.api_usage.all_time.prompt_tokens, locale)} in · ${formatCount(data.api_usage.all_time.completion_tokens, locale)} out`}
            />
            <UsageMetric
              icon={Timer}
              label={t("P95 延遲")}
              value={`${formatCount(Math.round(data.api_usage.all_time.p95_latency_ms), locale)} ms`}
              detail={t("平均 {value} ms", { value: formatCount(Math.round(data.api_usage.all_time.average_latency_ms), locale) })}
            />
            <UsageMetric
              icon={Activity}
              label={t("失敗請求")}
              value={formatCount(data.api_usage.all_time.failed_requests, locale)}
              detail={data.api_usage.all_time.requests
                ? t("{value}% 失敗率", { value: ((data.api_usage.all_time.failed_requests / data.api_usage.all_time.requests) * 100).toFixed(1) })
                : t("未有請求")}
              warning={data.api_usage.all_time.failed_requests > 0}
            />
          </div>

          <div className="provider-ledger">
            <div className="provider-ledger-header">
              <span>{t("供應商")}</span>
              <span>{t("請求數")}</span>
              <span>{t("輸入字元")}</span>
              <span>{t("輸出字元")}</span>
              <span>{t("平均延遲")}</span>
              <span>{t("狀態")}</span>
            </div>
            {data.api_usage.all_time.providers.length ? (
              data.api_usage.all_time.providers.map((provider) => (
                <div className="provider-ledger-row" key={provider.provider}>
                  <b>{providerName(provider.provider, locale)}</b>
                  <span>{formatCount(provider.requests, locale)}</span>
                  <span>{formatCount(provider.source_characters, locale)}</span>
                  <span>{formatCount(provider.response_characters, locale)}</span>
                  <span>{formatCount(Math.round(provider.average_latency_ms), locale)} ms</span>
                  <span className={provider.failed_requests ? "usage-warning" : "usage-ok"}>
                    {provider.failed_requests
                      ? t("{count} 次失敗", { count: provider.failed_requests })
                      : t("健康")}
                  </span>
                </div>
              ))
            ) : (
              <p className="empty-ledger">{t("第一個 API request 完成後，用量會即時出現喺呢度。")}</p>
            )}
          </div>

          {data.api_usage.active_session && (
            <div className="session-usage-strip">
              <span>{t("今次對話")}</span>
              <b>{t("{count} 個請求", { count: formatCount(data.api_usage.active_session.requests, locale) })}</b>
              <b>{t("{count} 個輸入字元", { count: formatCount(data.api_usage.active_session.source_characters, locale) })}</b>
              <b>{t("{count} 個輸出字元", { count: formatCount(data.api_usage.active_session.response_characters, locale) })}</b>
            </div>
          )}
        </section>
      )}

      <section className="error-strip">
        <span>{t("最近訊號")}</span>
        {data.recent_errors.length ? data.recent_errors.map((item, i) => <p key={i}>{item.message}</p>) : <p className="quiet">{t("沒有近期錯誤。系統保持安靜。")}</p>}
      </section>
    </div>
  );
}

function Status({ icon: Icon, label, value, good }: { icon: typeof Bot; label: string; value: string; good: boolean }) {
  return <div><Icon size={17} /><span><small>{label}</small><b>{value}</b></span><i className={good ? "good" : ""} /></div>;
}
function ProviderSetupNotice({ text }: { text: string }) {
  return <div className="engine-setup-notice"><span>{text}</span></div>;
}
function translationProviderStatus(
  config: ModelConfig,
  provider: "azure" | "google" | "lm_studio",
  t: (key: TranslationKey) => string,
) {
  const status = config.translation_providers.find((item) => item.value === provider)?.status;
  if (status === "ready") return t("服務已連線，可以使用");
  if (status === "configured") return t("設定已保存；保存時會測試連線");
  if (status === "model_missing") return t("服務已連線，但指定模型未載入");
  if (status === "unavailable") return t("服務目前無法連線");
  return t("尚未完成設定");
}
function Metric({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof Cpu }) {
  return <div className="metric">{Icon && <Icon size={16} />}<small>{label}</small><strong>{value}</strong></div>;
}
function UsageMetric({ icon: Icon, label, value, detail, warning = false }: { icon: typeof Activity; label: string; value: string; detail: string; warning?: boolean }) {
  return <article className={warning ? "warning" : ""}><span><Icon size={16} /></span><small>{label}</small><strong>{value}</strong><em>{detail}</em></article>;
}
function formatCount(value: number, locale: UiLocale) {
  return new Intl.NumberFormat(locale).format(value || 0);
}
function providerName(provider: string, locale: UiLocale) {
  const names: Record<string, string> = {
    google: "Google Translate",
    azure: "Azure Translator",
    lm_studio: locale === "en" ? "LM Studio local LLM" : "LM Studio 本機 LLM",
  };
  return names[provider] || provider;
}
function whisperModelLabel(value: WhisperModelId, fallback: string, locale: UiLocale) {
  if (value === "large-v3") return "Whisper Large v3";
  if (value === "turbo") return "Whisper Large v3 Turbo";
  if (value === "cantonese-turbo-local") {
    return locale === "en" ? "Cantonese Turbo 16" : "粵語 Turbo 16";
  }
  return fallback;
}
function whisperModelDescription(
  value: WhisperModelId,
  fallback: string,
  t: (key: TranslationKey) => string,
) {
  if (value === "large-v3") return t("最高完整度基準");
  if (value === "turbo") return t("較快、較低延遲");
  if (value === "cantonese-turbo-local") return t("ylpeter 粵語微調 · 本機");
  return fallback;
}
function formatDuration(seconds: number, locale: UiLocale) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return locale === "en" ? `${h}h ${m}m` : `${h} 小時 ${m} 分鐘`;
}
