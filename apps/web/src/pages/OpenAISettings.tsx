import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, KeyRound, LoaderCircle, Save, Trash2 } from "lucide-react";
import { api } from "../api";
import type { OpenAIConfig } from "../types";

export function OpenAISettings({ onChange }: { onChange: () => void }) {
  const [config, setConfig] = useState<OpenAIConfig | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gpt-4.1-mini");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    api<OpenAIConfig>("/api/config/openai")
      .then((value) => {
        setConfig(value);
        setModel(value.model);
      })
      .catch(() => setError("Could not load OpenAI settings. Reload this page to try again."));
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const value = await api<OpenAIConfig>("/api/config/openai", {
        method: "PUT",
        body: JSON.stringify({ api_key: apiKey.trim() || null, model: model.trim() }),
      });
      setConfig(value);
      setModel(value.model);
      setApiKey("");
      setNotice("Connection verified and saved.");
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save OpenAI settings.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setConfig(await api<OpenAIConfig>("/api/config/openai", { method: "DELETE" }));
      setApiKey("");
      setNotice("API key removed. Add a key to use OpenAI again.");
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the API key.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="openai-settings panel" id="openai-settings" aria-labelledby="openai-heading">
      <div className="model-panel-heading">
        <div>
          <h2 id="openai-heading">
            <KeyRound size={19} /> OpenAI connection
          </h2>
        </div>
        <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
          Get an API key <ExternalLink size={14} />
        </a>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy || !config}>
          <div className="provider-fields provider-field-columns">
            <label>
              OpenAI API key
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                minLength={20}
                maxLength={512}
                placeholder={
                  config?.configured ? "Saved; leave blank to keep it" : "Paste your OpenAI API key"
                }
              />
            </label>
            <label>
              Summary and action items model ID
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                required
                list="openai-text-models"
                pattern="[A-Za-z0-9][A-Za-z0-9._:\-]{0,199}"
                maxLength={200}
                spellCheck={false}
              />
            </label>
          </div>
          <datalist id="openai-text-models">
            <option value="gpt-4.1-mini">GPT-4.1 mini</option>
            <option value="gpt-4.1">GPT-4.1</option>
          </datalist>
          <p className="openai-key-status">
            <CheckCircle2 size={15} />{" "}
            {config
              ? config.configured
                ? "API key saved on this computer"
                : "No API key saved"
              : "Loading OpenAI settings…"}
          </p>
          <p className="openai-disclosure">Verification uses a small paid request.</p>
          <div className="model-save-row">
            {config?.configured && (
              <button
                type="button"
                className="openai-remove"
                onClick={() => {
                  if (window.confirm("Remove your saved OpenAI key?")) void remove();
                }}
              >
                <Trash2 size={15} /> Remove key
              </button>
            )}
            <button
              type="submit"
              className="primary-action"
              disabled={!model.trim() || (!apiKey.trim() && !config?.configured)}
            >
              {busy ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
              {busy ? "Verifying…" : "Verify and save OpenAI"}
            </button>
          </div>
        </fieldset>
      </form>
      {notice && (
        <p className="openai-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="openai-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
