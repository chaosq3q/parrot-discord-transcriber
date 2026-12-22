import { Languages, Mic2 } from "lucide-react";
import type { DashboardData } from "../types";

export function EngineStatus({ live }: { live: DashboardData | null }) {
  if (!live) return null;
  const status = {
    ready: "Ready", connecting: "Connecting", streaming: "Streaming connected",
    error: "Connection error", not_ready: "Setup required",
  }[live.transcription_status];
  return (
    <section className="engine-status" aria-label="Active language engines">
      <div>
        <Mic2 size={15} />
        <span><small>Transcription · {live.transcription_provider === "openai" ? "OpenAI" : live.transcription_provider === "personal-qwen" ? "Personal Qwen" : "Whisper"}</small>
          <strong>{live.transcription_model}</strong></span>
        <span className="engine-status-detail">
          {live.transcription_mode === "realtime" ? "Realtime streaming" : live.transcription_mode === "phrase" ? "Phrase-based" : "Local rolling"}
          <small>{status}</small>
        </span>
      </div>
      <div>
        <Languages size={15} />
        <span><small>Translation · {live.translation_provider_label}</small>
          <strong>{live.translation_model}</strong></span>
        <span className="engine-status-detail">
          {live.translation_queue > 0 ? `${live.translation_queue} queued` : "After final captions"}
          <small>{live.translation_ready ? "Ready" : "Setup required"}</small>
        </span>
      </div>
      {live.transcription_error && <p role="alert">{live.transcription_error}</p>}
    </section>
  );
}
