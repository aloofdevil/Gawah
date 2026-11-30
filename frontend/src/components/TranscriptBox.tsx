// Shows what the app is hearing, live. Seeing your own words appear is what
// makes people trust that the mic is working.

interface Props {
  transcript: string;
  interim?: string;
  listening?: boolean;
}

export default function TranscriptBox({ transcript, interim, listening }: Props) {
  const empty = !transcript && !interim;
  if (empty && !listening) return null;

  return (
    <div
      aria-live="polite"
      className={`min-h-[4.5rem] animate-fade rounded-lg border border-s-2 bg-paper/60 px-4 py-3 text-speak leading-relaxed
                  transition-colors duration-300 ${listening ? "border-seal/30 border-s-seal" : "border-line border-s-line-strong"}`}
    >
      {transcript}
      {interim && <span className="text-muted">{transcript ? " " : ""}{interim}</span>}
      {empty && <span className="inline-block animate-pulse text-muted">…</span>}
    </div>
  );
}
