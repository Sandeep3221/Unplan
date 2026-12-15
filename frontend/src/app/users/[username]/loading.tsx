export default function Loading() {
  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]" role="status" aria-label="Loading profile">
      <span className="sr-only">Loading profile…</span>
      <div className="h-0.5 w-full bg-[var(--accent-soft)] motion-safe:animate-pulse" />
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 lg:px-8">
        <div className="mb-6 h-10 w-36 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
        <div className="flex flex-col gap-6 border-b border-[var(--border)] pb-8 sm:flex-row sm:items-start sm:gap-8">
          <div className="h-24 w-24 shrink-0 animate-pulse rounded-full bg-[var(--surface-tint)] sm:h-28 sm:w-28" />
          <div className="grid flex-1 gap-3">
            <div className="h-8 w-56 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
            <div className="h-4 w-40 animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
            <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
