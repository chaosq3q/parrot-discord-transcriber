import type { Preferences, RecordingTrack, Segment, Session } from "./types";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: response.statusText }));
    const detail = Array.isArray(body.detail)
      ? body.detail.map((item: { msg: string }) => item.msg).join("; ")
      : body.detail;
    throw new Error(detail || "Request failed");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export const getSessions = () => api<Session[]>("/api/sessions");
export const getSegments = (
  id: string,
  options: { limit?: number; beforeSequence?: number } = {},
) => {
  const params = new URLSearchParams();
  if (options.limit) params.set("limit", String(options.limit));
  if (options.beforeSequence) {
    params.set("before_sequence", String(options.beforeSequence));
  }
  const query = params.size ? `?${params}` : "";
  return api<Segment[]>(`/api/sessions/${id}/segments${query}`);
};
export const getRecordingTracks = (id: string) =>
  api<RecordingTrack[]>(`/api/sessions/${id}/recording-tracks`);
export const getRecordingTrackClips = (
  sessionId: string,
  speakerId: string,
  options: { limit?: number; beforeSequence?: number } = {},
) => {
  const params = new URLSearchParams();
  params.set("limit", String(options.limit || 30));
  if (options.beforeSequence) {
    params.set("before_sequence", String(options.beforeSequence));
  }
  return api<Segment[]>(
    `/api/sessions/${sessionId}/recording-tracks/${speakerId}/clips?${params}`,
  );
};
export const getPreferences = () => api<Preferences>("/api/preferences");
export const savePreferences = (body: Preferences) =>
  api<Preferences>("/api/preferences", { method: "PUT", body: JSON.stringify(body) });
