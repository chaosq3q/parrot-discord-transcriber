import { Headphones, Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { AudioRecording } from "../types";
import { useI18n } from "../i18n";

export function SegmentAudioPlayer({
  recording,
  compact = false,
}: {
  recording: AudioRecording;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const duration = recording.duration_ms / 1000;

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      await audio.play();
    } else {
      audio.pause();
    }
  }

  function seek(value: number) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setCurrentTime(value);
  }

  const formatTime = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60)
      .toString()
      .padStart(2, "0")}`;

  return (
    <div className={`segment-audio-player${compact ? " inline-audio" : ""}`}>
      <button
        className="audio-play-button"
        onClick={togglePlayback}
        title={playing ? t("暫停原聲") : t("播放原聲")}
        aria-label={playing ? t("暫停原聲") : t("播放原聲")}
      >
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      {!compact && (
        <span className="audio-recording-label">
          <Headphones size={13} />
          {t("原聲")}
        </span>
      )}
      {(!compact || playing || currentTime > 0) && (
        <>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.05}
            value={Math.min(currentTime, duration)}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label={t("原聲播放進度")}
          />
          <time>
            {formatTime(currentTime)} / {formatTime(duration)}
          </time>
        </>
      )}
      <audio
        ref={audioRef}
        preload={compact ? "none" : "metadata"}
        src={`/api/recordings/${recording.id}`}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
      />
    </div>
  );
}
