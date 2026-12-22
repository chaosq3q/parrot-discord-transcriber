import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Bot,
  Braces,
  Cpu,
  Gauge,
  Languages,
  Thermometer,
  Timer,
} from "lucide-react";
import { useI18n, type UiLocale } from "../i18n";
import type { DashboardData, Role } from "../types";

export function Health({ data, role }: { data: DashboardData; role: Role }) {
  const { locale, t } = useI18n();
  const gpuPercent =
    data.gpu.used_vram_mb && data.gpu.total_vram_mb
      ? Math.round((data.gpu.used_vram_mb / data.gpu.total_vram_mb) * 100)
      : 0;

  return (
    <div className="health-page">
      <section className="status-ribbon">
        <Status
          icon={Bot}
          label="Discord Bot"
          value={data.bot_connected ? t("已連線") : t("未啟用")}
          good={data.bot_connected}
        />
        <Status
          icon={Activity}
          label={
            data.transcription_provider === "openai"
              ? `OpenAI · ${data.transcription_mode === "realtime" ? "Realtime" : "Phrase-based"}`
              : data.transcription_provider === "personal-qwen"
                ? "Personal Qwen"
                : "Whisper"
          }
          value={
            data.transcription_status === "error"
              ? `${data.transcription_model} · Connection error`
              : data.transcription_ready
                ? data.transcription_model
                : data.transcription_provider === "openai"
                  ? t("尚未完成設定")
                  : data.transcription_enabled
                    ? t("載入失敗")
                    : t("待啟用")
          }
          good={data.transcription_ready && data.transcription_status !== "error"}
        />
        <Status
          icon={Languages}
          label={t("翻譯引擎")}
          value={`${providerName(data.translation_provider, locale)} · ${data.translation_model}`}
          good={data.translation_ready}
        />
        <Status icon={Gauge} label={t("運作時間")} value={formatDuration(data.uptime_seconds, locale)} good />
      </section>

      <div className="dashboard-grid">
        <section className="gpu-panel panel">
          <span className="panel-label">{t("GPU 記憶體")}</span>
          <div className="panel-title-row">
            <h2>{data.gpu.name || t("未偵測 GPU")}</h2>
            <span>{gpuPercent}%</span>
          </div>
          <div className="meter">
            <i style={{ width: `${gpuPercent}%` }} />
          </div>
          <div className="metric-triplet">
            <Metric
              label={t("已用")}
              value={data.gpu.used_vram_mb ? `${(data.gpu.used_vram_mb / 1024).toFixed(1)} GB` : "—"}
            />
            <Metric
              label={t("可用")}
              value={data.gpu.free_vram_mb ? `${(data.gpu.free_vram_mb / 1024).toFixed(1)} GB` : "—"}
            />
            <Metric label={t("溫度")} value={data.gpu.temperature_c ? `${data.gpu.temperature_c}°C` : "—"} />
          </div>
        </section>

        <section className="queue-panel panel">
          <span className="panel-label">{t("即時隊列")}</span>
          <div className="queue-row">
            <span>{t("轉錄")}</span>
            <b>{data.transcription_queue}</b>
            <div>
              <i style={{ width: `${Math.min(data.transcription_queue * 10, 100)}%` }} />
            </div>
          </div>
          <div className="queue-row">
            <span>{t("翻譯")}</span>
            <b>{data.translation_queue}</b>
            <div>
              <i style={{ width: `${Math.min(data.translation_queue * 10, 100)}%` }} />
            </div>
          </div>
          <div className="queue-row">
            <span>{t("收音中")}</span>
            <b>{data.audio_buffer_count}</b>
            <div>
              <i style={{ width: `${Math.min(data.audio_buffer_count * 25, 100)}%` }} />
            </div>
          </div>
          <div className="queue-row">
            <span>{t("開放訊息")}</span>
            <b>{data.open_segment_count}</b>
            <div>
              <i style={{ width: `${Math.min(data.open_segment_count * 25, 100)}%` }} />
            </div>
          </div>
        </section>

        <section className="system-panel panel">
          <span className="panel-label">{t("主機")}</span>
          <div className="host-metrics">
            <Metric label="CPU" value={`${data.cpu_percent}%`} icon={Cpu} />
            <Metric label="RAM" value={`${data.ram_percent}%`} icon={Gauge} />
            <Metric label="GPU" value={`${data.gpu.utilization_percent ?? 0}%`} icon={Activity} />
            <Metric label="TEMP" value={`${data.gpu.temperature_c ?? "—"}°`} icon={Thermometer} />
          </div>
        </section>
      </div>
      {role === "admin" && (
        <section className="usage-ledger panel">
          <div className="usage-ledger-heading">
            <div>
              <span className="panel-label">{t("API 用量")}</span>
              <h2>{t("API 用量帳本")}</h2>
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
              detail={t("{count} 次成功", {
                count: formatCount(data.api_usage.all_time.successful_requests, locale),
              })}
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
              detail={t("平均 {value} ms", {
                value: formatCount(Math.round(data.api_usage.all_time.average_latency_ms), locale),
              })}
            />
            <UsageMetric
              icon={Activity}
              label={t("失敗請求")}
              value={formatCount(data.api_usage.all_time.failed_requests, locale)}
              detail={
                data.api_usage.all_time.requests
                  ? t("{value}% 失敗率", {
                      value: (
                        (data.api_usage.all_time.failed_requests / data.api_usage.all_time.requests) *
                        100
                      ).toFixed(1),
                    })
                  : t("未有請求")
              }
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
              <b>
                {t("{count} 個請求", { count: formatCount(data.api_usage.active_session.requests, locale) })}
              </b>
              <b>
                {t("{count} 個輸入字元", {
                  count: formatCount(data.api_usage.active_session.source_characters, locale),
                })}
              </b>
              <b>
                {t("{count} 個輸出字元", {
                  count: formatCount(data.api_usage.active_session.response_characters, locale),
                })}
              </b>
            </div>
          )}
        </section>
      )}

      <section className="error-strip">
        <span>{t("最近訊號")}</span>
        {data.recent_errors.length ? (
          data.recent_errors.map((item, i) => <p key={i}>{item.message}</p>)
        ) : (
          <p className="quiet">{t("沒有近期錯誤。系統保持安靜。")}</p>
        )}
      </section>
    </div>
  );
}

function Status({
  icon: Icon,
  label,
  value,
  good,
}: {
  icon: typeof Bot;
  label: string;
  value: string;
  good: boolean;
}) {
  return (
    <div>
      <Icon size={17} />
      <span>
        <small>{label}</small>
        <b title={value}>{value}</b>
      </span>
      <i className={good ? "good" : ""} />
    </div>
  );
}
function Metric({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof Cpu }) {
  return (
    <div className="metric">
      {Icon && <Icon size={16} />}
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
function UsageMetric({
  icon: Icon,
  label,
  value,
  detail,
  warning = false,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  detail: string;
  warning?: boolean;
}) {
  return (
    <article className={warning ? "warning" : ""}>
      <span>
        <Icon size={16} />
      </span>
      <small>{label}</small>
      <strong>{value}</strong>
      <em>{detail}</em>
    </article>
  );
}
function formatCount(value: number, locale: UiLocale) {
  return new Intl.NumberFormat(locale).format(value || 0);
}
function providerName(provider: string, locale: UiLocale) {
  const names: Record<string, string> = {
    google: "Google Translate",
    azure: "Azure Translator",
    openai: "OpenAI",
    lm_studio: locale === "en" ? "LM Studio" : "LM Studio 本機 LLM",
  };
  return names[provider] || provider;
}
function formatDuration(seconds: number, locale: UiLocale) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return locale === "en" ? `${h}h ${m}m` : `${h} 小時 ${m} 分鐘`;
}
