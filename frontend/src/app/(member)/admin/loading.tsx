export default function Loading() {
  return (
    <div role="status" className="h-0.5 rounded-full bg-[var(--accent-soft)] motion-safe:animate-pulse">
      <span className="sr-only">Loading console…</span>
    </div>
  );
}
