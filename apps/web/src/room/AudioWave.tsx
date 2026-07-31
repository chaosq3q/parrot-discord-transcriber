export function AudioWave() {
  return (
    <span className="audio-wave" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((number) => (
        <i key={number} />
      ))}
    </span>
  );
}
