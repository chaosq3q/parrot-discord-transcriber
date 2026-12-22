import { useState } from "react";
import { ClipboardList, Copy, Download, FileText, LoaderCircle } from "lucide-react";
import { api } from "../api";
import type { SessionAIResult } from "../types";

export function SessionAssistant({ sessionId }: { sessionId: string }) {
  const [language, setLanguage] = useState("zh-HK");
  const [busy, setBusy] = useState<SessionAIResult["action"] | null>(null);
  const [result, setResult] = useState<SessionAIResult | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function generate(action: SessionAIResult["action"]) {
    setBusy(action);
    setError("");
    setCopied(false);
    try {
      setResult(
        await api<SessionAIResult>(`/api/sessions/${sessionId}/ai`, {
          method: "POST",
          body: JSON.stringify({ action, language }),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate a result. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="session-assistant" aria-label="OpenAI conversation tools">
      <p>
        Generating sends final captions to OpenAI. <a href="/dashboard#openai-settings">API settings</a>
      </p>
      <div className="assistant-controls">
        <label>
          Output language
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            disabled={Boolean(busy)}
          >
            <option value="zh-HK">廣東話（繁體）</option>
            <option value="zh-TW">繁體中文</option>
            <option value="en">English</option>
            <option value="ja">日本語</option>
          </select>
        </label>
        <button onClick={() => generate("summary")} disabled={Boolean(busy)}>
          {busy === "summary" ? <LoaderCircle size={16} className="spin" /> : <FileText size={16} />}
          {busy === "summary" ? "Summarising…" : "Generate summary"}
        </button>
        <button onClick={() => generate("action_items")} disabled={Boolean(busy)}>
          {busy === "action_items" ? (
            <LoaderCircle size={16} className="spin" />
          ) : (
            <ClipboardList size={16} />
          )}
          {busy === "action_items" ? "Extracting…" : "Extract action items"}
        </button>
      </div>
      <div aria-live="polite" aria-busy={Boolean(busy)}>
        {result && (
          <div className="assistant-result">
            <div className="assistant-result-heading">
              <h4>{result.action === "summary" ? "Conversation summary" : "Action items"}</h4>
              <span>
                {result.model} · {result.segment_count} final captions · {result.language}
              </span>
            </div>
            <p className="assistant-result-text">{result.text}</p>
            <div className="assistant-result-actions">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(result.text);
                    setCopied(true);
                  } catch {
                    setError("Clipboard unavailable. Download the result as TXT instead.");
                  }
                }}
              >
                <Copy size={14} /> {copied ? "Copied" : "Copy"}
              </button>
              <button
                onClick={() => {
                  const url = URL.createObjectURL(
                    new Blob([result.text], { type: "text/plain;charset=utf-8" }),
                  );
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `${result.action}-${sessionId}.txt`;
                  link.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download size={14} /> Download TXT
              </button>
            </div>
            <small>AI-generated; check against the transcript. Download to keep this result.</small>
          </div>
        )}
      </div>
      {error && (
        <p className="openai-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
