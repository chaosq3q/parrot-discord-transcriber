import { useEffect, useState } from "react";
import {
  Bot,
  Cloud,
  Download,
  ExternalLink,
  Gauge,
  HardDrive,
  KeyRound,
  Languages,
  LoaderCircle,
  Mic,
  Save,
  ShieldCheck,
  Unplug,
  Zap,
} from "lucide-react";
import { Health } from "./Health";
import { Privacy } from "./Privacy";
import { api } from "../api";
import { OpenAISettings } from "./OpenAISettings";
import type { DashboardData, DiscordConfig, ModelConfig, Role, WhisperModelId } from "../types";
import { localizedError, useI18n, type TranslationKey, type UiLocale } from "../i18n";

export function Dashboard({ role }: { role: Role }) {
  const { locale, t } = useI18n();
  const [data, setData] = useState<DashboardData | null>(null);
  const tabs =
    role === "admin" ? ["Models", "Discord", "OpenAI", "Privacy", "Health"] : ["Privacy", "Health"];
  const [tab, setTab] = useState(() => {
    if (location.pathname === "/privacy") return "Privacy";
    if (location.hash === "#openai-settings" && role === "admin") return "OpenAI";
    return tabs.find((name) => location.hash === "#" + name.toLowerCase()) || tabs[0];
  });
  const [discordConfig, setDiscordConfig] = useState<DiscordConfig | null>(null);
  const [token, setToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [error, setError] = useState("");
  const [modelConfig, setModelConfig] = useState<ModelConfig | null>(null);
  const [whisperModel, setWhisperModel] = useState<WhisperModelId>("large-v3");
  const [whisperEnabled, setWhisperEnabled] = useState(false);
  const [transcriptionProvider, setTranscriptionProvider] = useState<"whisper" | "openai" | "personal-qwen">(
    "whisper",
  );
  const [audioModel, setAudioModel] =
    useState<ModelConfig["openai_transcription_model"]>("gpt-live-transcribe");
  const [realtimeDelay, setRealtimeDelay] = useState<ModelConfig["openai_realtime_delay"]>("low");
  const [translationProvider, setTranslationProvider] =
    useState<ModelConfig["translation_provider"]>("lm_studio");
  const [azureKey, setAzureKey] = useState("");
  const [azureRegion, setAzureRegion] = useState("eastasia");
  const [googleKey, setGoogleKey] = useState("");
  const [openaiTranslationModel, setOpenaiTranslationModel] = useState("");
  const [lmStudioUrl, setLmStudioUrl] = useState("http://127.0.0.1:1234");
  const [lmStudioModel, setLmStudioModel] = useState("qwen3.5-2b");
  const [savingModels, setSavingModels] = useState(false);
  const [modelNotice, setModelNotice] = useState("");

  async function refresh() {
    setData(await api<DashboardData>("/api/dashboard"));
  }

  useEffect(() => {
    refresh();

    if (role === "admin") {
      api<DiscordConfig>("/api/config/discord").then(setDiscordConfig);

      api<ModelConfig>("/api/config/models").then(applyModelConfig);
    }
  }, [role]);

  useEffect(() => {
    if (tab !== "Health") return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [tab]);

  function applyModelConfig(config: ModelConfig) {
    setModelConfig(config);
    setWhisperModel(config.whisper_model);
    setWhisperEnabled(config.whisper_enabled);
    setTranscriptionProvider(config.transcription_provider);
    setAudioModel(config.openai_transcription_model);
    setRealtimeDelay(config.openai_realtime_delay);
    setTranslationProvider(config.translation_provider);
    setOpenaiTranslationModel(config.openai_translation_model);
    setAzureRegion(config.azure_translator_region);
    setLmStudioUrl(config.lm_studio_url);
    setLmStudioModel(config.lm_studio_model);
    setAzureKey("");
    setGoogleKey("");
  }

  useEffect(() => {
    if (!modelConfig?.whisper_models.some((model) => model.install_status === "downloading")) return;
    const timer = setInterval(() => {
      api<ModelConfig>("/api/config/models")
        .then(setModelConfig)
        .catch(() => undefined);
    }, 1500);
    return () => clearInterval(timer);
  }, [modelConfig?.whisper_models.map((model) => model.install_status).join("|")]);

  async function configureBot() {
    setError("");
    setSavingToken(true);
    try {
      const configured = await api<DiscordConfig>("/api/config/discord", {
        method: "PUT",
        body: JSON.stringify({ token }),
      });
      setDiscordConfig(configured);
      setToken("");
      await refresh();
    } catch (err) {
      setError(localizedError(err, t, "無法連接 Discord"));
    } finally {
      setSavingToken(false);
    }
  }

  async function removeBot() {
    if (!window.confirm("Disconnect Discord and remove the saved token?")) return;
    const cleared = await api<DiscordConfig>("/api/config/discord", { method: "DELETE" });
    setDiscordConfig(cleared);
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
          transcription_provider: transcriptionProvider,
          openai_transcription_model: audioModel,
          openai_realtime_delay: realtimeDelay,
          whisper_enabled: whisperEnabled,
          translation_provider: translationProvider,
          azure_translator_key: azureKey || null,
          azure_translator_region: azureRegion,
          google_translate_api_key: googleKey || null,
          openai_translation_model: openaiTranslationModel.trim() || null,
          lm_studio_url: lmStudioUrl,
          lm_studio_model: lmStudioModel,
        }),
      });
      applyModelConfig(updated);
      setModelNotice(t("引擎設定已保存，新字幕會使用所選轉錄及翻譯服務。"));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("未能保存模型設定"));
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
  function selectTab(name: string) {
    setTab(name);
    setError("");
    history.replaceState({}, "", "/dashboard#" + name.toLowerCase());
    void refresh();
  }

  return (
    <div className="desk-page dashboard-page">
      <header className="desk-heading">
        <h1>Settings</h1>
      </header>
      <div className="desk-tabs">
        {tabs.map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => selectTab(name)}>
            {name}
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {tab === "Health" && <Health data={data} role={role} />}
      {tab === "Privacy" && <Privacy role={role} />}
      {tab === "Discord" && role === "admin" && (
        <section className="control-panel panel">
          <h2>Discord bot</h2>
          {discordConfig && !discordConfig.connected && (
            <div className="token-console">
              <div className="token-heading">
                <span>
                  <KeyRound size={17} />
                </span>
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
          {discordConfig?.connected && (
            <div className="bot-connected-strip">
              <span>
                <i />
                <Bot size={16} />
              </span>
              <div>
                <strong>{discordConfig.bot_name}</strong>
                <small>Connected</small>
              </div>
              <button disabled={!!data.active_session} title={t("移除 Discord Token")} onClick={removeBot}>
                <Unplug size={15} />
              </button>
            </div>
          )}
        </section>
      )}
      {tab === "OpenAI" && role === "admin" && (
        <OpenAISettings
          onChange={() => {
            void api<ModelConfig>("/api/config/models").then(setModelConfig);
            void refresh();
          }}
        />
      )}
      {tab === "Models" && role === "admin" && modelConfig && (
        <section className="model-control-panel panel">
          {data.active_session && <p className="panel-hint">End the session to change transcription.</p>}
          <div className="engine-config-grid">
            <div className="whisper-config">
              <label className="transcription-provider-field">
                Transcription provider
                <select
                  value={transcriptionProvider}
                  disabled={Boolean(data.active_session)}
                  onChange={(event) =>
                    setTranscriptionProvider(event.target.value as "whisper" | "openai" | "personal-qwen")
                  }
                >
                  <option value="personal-qwen">Personal Qwen · local CUDA Graph</option>
                  <option value="whisper">Whisper · local</option>
                  <option value="openai">OpenAI · cloud</option>
                </select>
              </label>
              {transcriptionProvider === "personal-qwen" ? (
                <div className="cloud-transcription-info">
                  <h3>Qwen3-ASR-0.6B</h3>
                  <p>
                    {data.transcription_provider === "personal-qwen"
                      ? data.transcription_ready
                        ? "Ready"
                        : "Check model setup"
                      : "Local · CUDA Graph"}
                  </p>
                </div>
              ) : transcriptionProvider === "openai" ? (
                <div className="cloud-transcription-info">
                  <h3>OpenAI speech to text</h3>
                  <label className="transcription-provider-field">
                    Transcription model
                    <select
                      value={audioModel}
                      disabled={Boolean(data.active_session)}
                      onChange={(event) =>
                        setAudioModel(event.target.value as ModelConfig["openai_transcription_model"])
                      }
                    >
                      {modelConfig.openai_transcription_models.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {audioModel === "gpt-live-transcribe" ? (
                    <>
                      <label className="transcription-provider-field">
                        Streaming delay
                        <select
                          value={realtimeDelay}
                          disabled={Boolean(data.active_session)}
                          onChange={(event) =>
                            setRealtimeDelay(event.target.value as ModelConfig["openai_realtime_delay"])
                          }
                        >
                          <option value="minimal">Minimal · earliest partial captions</option>
                          <option value="low">Low · live captions</option>
                          <option value="medium">Medium · more context</option>
                          <option value="high">High · more time for accuracy</option>
                          <option value="xhigh">Extra high · longest delay</option>
                        </select>
                      </label>
                    </>
                  ) : null}
                  <p>Audio goes to OpenAI even when recording is off. Usage is billed.</p>
                  <button className="text-action" onClick={() => selectTab("OpenAI")}>
                    {modelConfig.openai_key_configured ? "Manage API key" : "Add API key"}
                  </button>
                </div>
              ) : (
                <>
                  <div className="engine-title">
                    <span>
                      <Mic size={18} />
                    </span>
                    <div>
                      <b>{t("Whisper 轉錄模型")}</b>
                    </div>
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
                  <details className="model-install-list">
                    <summary>Manage downloads</summary>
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
                          <a
                            href={option.upstream_url}
                            target="_blank"
                            rel="noreferrer"
                            title={t("查看模型來源")}
                          >
                            <ExternalLink size={14} />
                          </a>
                          {!option.installed && option.downloadable && (
                            <button
                              type="button"
                              onClick={() => downloadWhisperModel(option.value)}
                              disabled={
                                Boolean(data.active_session) || option.install_status === "downloading"
                              }
                            >
                              {option.install_status === "downloading" ? (
                                <LoaderCircle className="spin" size={14} />
                              ) : (
                                <Download size={14} />
                              )}
                              {option.install_status === "downloading" ? t("下載中…") : t("下載")}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </details>
                </>
              )}
            </div>

            <div className="translation-config">
              <div className="engine-title">
                <span>
                  <Languages size={18} />
                </span>
                <div>
                  <b>{t("即時翻譯 Provider")}</b>
                </div>
              </div>
              <div className="provider-tabs">
                <button
                  className={translationProvider === "azure" ? "selected" : ""}
                  onClick={() => setTranslationProvider("azure")}
                >
                  <Cloud size={15} /> Azure
                </button>
                <button
                  className={translationProvider === "google" ? "selected" : ""}
                  onClick={() => setTranslationProvider("google")}
                >
                  <Cloud size={15} /> Google
                </button>
                <button
                  className={translationProvider === "openai" ? "selected" : ""}
                  onClick={() => setTranslationProvider("openai")}
                >
                  <Cloud size={15} /> OpenAI
                </button>
                <button
                  className={translationProvider === "lm_studio" ? "selected" : ""}
                  onClick={() => setTranslationProvider("lm_studio")}
                >
                  <HardDrive size={15} /> {t("本機 LLM")}
                </button>
              </div>

              {translationProvider === "openai" && (
                <div className="provider-fields">
                  <label>
                    OpenAI translation model
                    <input
                      value={openaiTranslationModel}
                      onChange={(event) => setOpenaiTranslationModel(event.target.value)}
                      list="openai-translation-models"
                      maxLength={200}
                      spellCheck={false}
                    />
                  </label>
                  <datalist id="openai-translation-models">
                    <option value="gpt-6-luna">GPT-6 Luna</option>
                    <option value="gpt-4.1-mini">GPT-4.1 mini</option>
                    <option value="gpt-4.1">GPT-4.1</option>
                  </datalist>
                  {openaiTranslationModel.trim() === "gpt-6-luna" && <p>Reasoning is off for GPT-6 Luna.</p>}
                  <p>
                    <i className={modelConfig.openai_key_configured ? "ready" : ""} />
                    {modelConfig.openai_key_configured
                      ? "API key configured"
                      : "No OpenAI API key configured"}
                  </p>
                  <button className="text-action" onClick={() => selectTab("OpenAI")}>
                    Manage API key
                  </button>
                  <p>Final captions are sent to OpenAI for translation.</p>
                </div>
              )}
              {translationProvider === "azure" && (
                <div className="provider-fields">
                  <label>
                    {t("Azure API Key")}
                    <input
                      type="password"
                      autoComplete="off"
                      value={azureKey}
                      onChange={(event) => setAzureKey(event.target.value)}
                      placeholder={
                        modelConfig.azure_key_configured
                          ? t("已保存；留空代表沿用")
                          : t("貼上 Azure Translator key")
                      }
                    />
                  </label>
                  <label>
                    {t("資源區域")}
                    <input
                      value={azureRegion}
                      onChange={(event) => setAzureRegion(event.target.value)}
                      placeholder="eastasia"
                    />
                  </label>
                  <p>
                    <i className={modelConfig.azure_key_configured ? "ready" : ""} />{" "}
                    {modelConfig.azure_key_configured ? t("API key 已配置") : t("未配置 API key")}
                  </p>
                  {!modelConfig.azure_key_configured && (
                    <ProviderSetupNotice
                      text={t("請輸入 Azure Translator key 及資源區域，再按驗證並保存。")}
                    />
                  )}
                </div>
              )}
              {translationProvider === "google" && (
                <div className="provider-fields">
                  <label>
                    {t("Google Translate API Key")}
                    <input
                      type="password"
                      autoComplete="off"
                      value={googleKey}
                      onChange={(event) => setGoogleKey(event.target.value)}
                      placeholder={
                        modelConfig.google_key_configured
                          ? t("已保存；留空代表沿用")
                          : t("貼上 Google Cloud API key")
                      }
                    />
                  </label>
                  <p>
                    <i className={modelConfig.google_key_configured ? "ready" : ""} />{" "}
                    {modelConfig.google_key_configured ? t("API key 已配置") : t("未配置 API key")}
                  </p>
                  {!modelConfig.google_key_configured && (
                    <ProviderSetupNotice
                      text={t("請輸入 Google Cloud Translation API key，再按驗證並保存。")}
                    />
                  )}
                </div>
              )}
              {translationProvider === "lm_studio" && (
                <div className="provider-fields">
                  <div className="provider-field-columns">
                    <label>
                      {t("LM Studio 網址")}
                      <input value={lmStudioUrl} onChange={(event) => setLmStudioUrl(event.target.value)} />
                    </label>
                    <label>
                      {t("模型 ID")}
                      <input
                        value={lmStudioModel}
                        onChange={(event) => setLmStudioModel(event.target.value)}
                      />
                    </label>
                  </div>
                  <p>
                    <i
                      className={
                        modelConfig.translation_providers.find((item) => item.value === "lm_studio")
                          ?.status === "ready"
                          ? "ready"
                          : ""
                      }
                    />
                    {translationProviderStatus(modelConfig, "lm_studio", t)}
                  </p>
                  {modelConfig.translation_providers.find((item) => item.value === "lm_studio")?.status !==
                    "ready" && (
                    <ProviderSetupNotice
                      text={t("請先開啟 LM Studio Local Server、載入指定模型，再按驗證並保存。")}
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="model-save-row">
            <span>{modelNotice}</span>
            <button
              className="primary-action"
              onClick={saveModels}
              disabled={savingModels || (translationProvider === "openai" && !openaiTranslationModel.trim())}
            >
              <Save size={16} /> {savingModels ? t("驗證服務及載入模型中…") : t("驗證並保存設定")}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function ProviderSetupNotice({ text }: { text: string }) {
  return (
    <div className="engine-setup-notice">
      <span>{text}</span>
    </div>
  );
}
function translationProviderStatus(
  config: ModelConfig,
  provider: ModelConfig["translation_provider"],
  t: (key: TranslationKey) => string,
) {
  const status = config.translation_providers.find((item) => item.value === provider)?.status;
  if (status === "ready") return t("服務已連線，可以使用");
  if (status === "configured") return t("設定已保存；保存時會測試連線");
  if (status === "model_missing") return t("服務已連線，但指定模型未載入");
  if (status === "unavailable") return t("服務目前無法連線");
  return t("尚未完成設定");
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
