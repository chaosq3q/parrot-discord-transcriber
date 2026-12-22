import type { Preferences, Segment, Translation } from "../types";
import type { TranslationKey } from "../i18n";

export const ROOM_LANGUAGES = [
  ["zh-HK", "Cantonese"],
  ["zh-TW", "Traditional Chinese"],
  ["zh-CN", "Simplified Chinese"],
  ["en", "English"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["fr", "French"],
  ["de", "German"],
  ["es", "Spanish"],
] as const;

const SPEAKER_COLORS = ["coral", "lime", "sky", "amber", "violet"] as const;

export type MessageActivity = "speaking" | "transcribing" | "settling" | "complete";

export function languageName(
  code: string,
  t: (key: TranslationKey) => string,
) {
  const name = ROOM_LANGUAGES.find(([languageCode]) => languageCode === code)?.[1];
  return name ? t(name) : code;
}

export function speakerColor(speakerId: string) {
  let hash = 0;
  for (const character of speakerId) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return SPEAKER_COLORS[hash % SPEAKER_COLORS.length];
}

export function currentTranslation(
  segment: Segment,
  targetLanguage: string,
): Translation | undefined {
  return segment.translations
    .filter(
      (translation) =>
        translation.target_language === targetLanguage &&
        translation.transcript_revision === segment.revision,
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

export function canTranslate(segment: Segment) {
  return segment.status === "final" &&
    Date.parse(segment.audio_ended_at) - Date.parse(segment.audio_started_at) >= 1_000;
}

export function translationText(preferences: Preferences, segment: Segment, translation?: Translation) {
  if (!preferences.show_translation) return "";
  if (translation?.status === "failed") return "Translation failed";
  const text = translation?.translated_text;
  if (preferences.show_original) return text && text !== (segment.corrected_text || segment.raw_text) ? text : "";
  if (text) return text;
  if (segment.status === "provisional") return "…";
  return canTranslate(segment) ? "Translating…" : "Translation unavailable";
}

export function displayTranslation(
  segment: Segment,
  targetLanguage: string,
): Translation | undefined {
  const exact = currentTranslation(segment, targetLanguage);
  if (exact?.translated_text || exact?.status === "failed") return exact;
  return (
    segment.translations
      .filter(
        (translation) =>
          translation.target_language === targetLanguage &&
          translation.status === "completed" &&
          Boolean(translation.translated_text),
      )
      .sort(
        (a, b) =>
          b.transcript_revision - a.transcript_revision ||
          b.created_at.localeCompare(a.created_at),
      )[0] || exact
  );
}
