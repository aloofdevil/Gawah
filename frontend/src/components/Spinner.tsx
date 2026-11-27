// A small spinner for buttons and waiting states. Pure CSS, no dependency.

export default function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Working"
      className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-current
                  border-t-transparent align-[-0.2em] ${className}`}
    />
  );
}
