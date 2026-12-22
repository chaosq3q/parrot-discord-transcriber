export type Role = "viewer" | "admin";

export interface Session {
  id: string;
  guild_id: string;
  guild_name: string;
  voice_channel_id: string;
  voice_channel_name: string;
  started_at: string;
  stopped_at: string | null;
  status: "starting" | "active" | "stopping" | "stopped" | "failed";
  transcript_count: number;
  translation_count: number;
  recording_enabled: boolean;
  recording_started_at: string | null;
  recording_count: number;
}

export interface Speaker {
  id: string;
  discord_user_id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  transcription_opt_out: boolean;
}

export interface Translation {
  id: string;
  transcript_segment_id: string;
  transcript_revision: number;
  target_language: string;
  translated_text: string;
  uncertain_terms: string[];
  prompt_version: string;
  created_at: string;
  status: string;
  error: string | null;
}

export interface AudioRecording {
  id: string;
  mime_type: string;
  codec: string;
  duration_ms: number;
  size_bytes: number;
  created_at: string;
}

export interface RecordingTrack {
  speaker: Speaker;
  clip_count: number;
  duration_ms: number;
  size_bytes: number;
  first_started_at: string;
  last_ended_at: string;
}

export interface Segment {
  id: string;
  session_id: string;
  speaker_id: string;
  sequence_number: number;
  source_language: string | null;
  raw_text: string;
  corrected_text: string | null;
  audio_started_at: string;
  audio_ended_at: string;
  revision: number;
  status: "provisional" | "final" | "failed";
  confidence: number | null;
  speaker: Speaker;
  translations: Translation[];
  translation_ready?: boolean;
  recording: AudioRecording | null;
}

export interface Preferences {
  target_language: string;
  show_original: boolean;
  show_translation: boolean;
  show_provisional: boolean;
  auto_scroll: boolean;
  speaker_filter: string[];
  font_size: number;
  show_timestamps: boolean;
  show_language_labels: boolean;
  show_mandarin_pinyin: boolean;
}

export interface RecordingStatus {
  backup_bytes: number;
  backup_count: number;
  backup_failed: boolean;
  clip_failed: boolean;
  last_write_seconds: number | null;
}

export interface DashboardData {
  recording_status?: RecordingStatus | null;
  voice_receive?: { connected: boolean; listening: boolean };
  uptime_seconds: number;
  cpu_percent: number;
  ram_percent: number;
  ram_used_gb: number;
  ram_total_gb: number;
  gpu: {
    name: string | null;
    total_vram_mb: number | null;
    used_vram_mb: number | null;
    free_vram_mb: number | null;
    utilization_percent: number | null;
    temperature_c: number | null;
  };
  bot_connected: boolean;
  active_session: Session | null;
  whisper_model: string;
  whisper_enabled: boolean;
  whisper_ready: boolean;
  transcription_provider: "whisper" | "openai" | "personal-qwen";
  transcription_model: string;
  transcription_enabled: boolean;
  transcription_ready: boolean;
  transcription_mode: "realtime" | "phrase" | "local";
  transcription_status: "ready" | "connecting" | "streaming" | "error" | "not_ready";
  transcription_error: string | null;
  lm_studio_model: string;
  translation_provider: "azure" | "google" | "lm_studio" | "openai";
  translation_provider_label: string;
  translation_ready: boolean;
  translation_model: string;
  translation_workers: number;
  transcription_queue: number;
  translation_queue: number;
  audio_buffer_count: number;
  open_segment_count: number;
  voice_member_count: number;
  voice_members: VoiceMember[];
  transcribing_user_id: string | null;
  transcribing_audio_started_at: string | null;
  recent_errors: Array<{ message: string; created_at: string; severity: string }>;
  api_usage: ApiUsageDashboard;
}

export interface ApiUsageProvider {
  provider: string;
  requests: number;
  successful_requests: number;
  failed_requests: number;
  source_characters: number;
  response_characters: number;
  total_tokens: number;
  average_latency_ms: number;
}

export interface ApiUsageSummary {
  requests: number;
  successful_requests: number;
  failed_requests: number;
  source_characters: number;
  request_characters: number;
  response_characters: number;
  request_bytes: number;
  response_bytes: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  average_latency_ms: number;
  p95_latency_ms: number;
  last_request_at: string | null;
  providers: ApiUsageProvider[];
}

export interface ApiUsageDashboard {
  all_time: ApiUsageSummary;
  active_session: ApiUsageSummary | null;
  pending_writes: number;
  write_failures: number;
}

export interface VoiceMember {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bot: boolean;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
}

export interface DiscordConfig {
  token_configured: boolean;
  connected: boolean;
  bot_name: string | null;
  guild_count: number;
}

export type WhisperModelId = "large-v3" | "turbo" | "cantonese-turbo-local";

export interface ModelConfig {
  transcription_provider: "whisper" | "openai" | "personal-qwen";
  openai_transcription_model: "gpt-live-transcribe" | "gpt-transcribe";
  openai_realtime_delay: "minimal" | "low" | "medium" | "high" | "xhigh";
  openai_transcription_models: Array<{ value: "gpt-live-transcribe" | "gpt-transcribe"; label: string }>;
  whisper_model: WhisperModelId;
  whisper_enabled: boolean;
  whisper_models: Array<{
    value: WhisperModelId;
    label: string;
    description: string;
    available: boolean;
    installed: boolean;
    install_status: "not_installed" | "downloading" | "installed" | "failed";
    downloadable: boolean;
    upstream_url: string;
    error_code: string | null;
  }>;
  translation_provider: "azure" | "google" | "lm_studio" | "openai";
  translation_providers: Array<{
    value: "azure" | "google" | "lm_studio" | "openai";
    label: string;
    configured: boolean;
    status: "ready" | "configured" | "missing_key" | "missing_configuration" | "unknown" | "unavailable" | "model_missing" | "not_selected";
  }>;
  azure_key_configured: boolean;
  azure_translator_region: string;
  google_key_configured: boolean;
  openai_key_configured: boolean;
  openai_model: string;
  openai_translation_model: string;
  lm_studio_url: string;
  lm_studio_model: string;
}

export interface OpenAIConfig {
  configured: boolean;
  model: string;
}

export interface SessionAIResult {
  action: "summary" | "action_items";
  language: string;
  text: string;
  model: string;
  segment_count: number;
  generated_at: string;
}
