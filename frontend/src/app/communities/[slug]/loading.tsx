export default function Loading() {
  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]" role="status" aria-label="Loading community">
      <span className="sr-only">Loading community…</span>
      <div className="h-0.5 w-full bg-[var(--accent-soft)] motion-safe:animate-pulse" />
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 lg:px-8">
        <div className="mb-4 h-6 w-28 animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
        <div className="-mx-4 aspect-[16/9] animate-pulse bg-[var(--surface-subtle)] sm:mx-0 sm:aspect-[21/9] sm:rounded-2xl" />
        <div className="mt-6 grid gap-3">
          <div className="h-8 w-2/3 max-w-md animate-pulse rounded-xl bg-[var(--surface-tint)]" />
          <div className="h-4 w-3/4 max-w-lg animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
        </div>
      </div>
    </div>
  );
}
