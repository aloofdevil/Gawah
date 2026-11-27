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
      className="min-h-[4.5rem] rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-speak leading-relaxed"
    >
      {transcript}
      {interim && <span className="text-stone-400">{transcript ? " " : ""}{interim}</span>}
      {empty && <span className="text-stone-400">…</span>}
    </div>
  );
}
