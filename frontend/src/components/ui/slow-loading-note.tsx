"use client";

import { useEffect, useState } from "react";

/** Explains an unusually long wait. Render it inside the loading state's status region. */
export function SlowLoadingNote() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 5_000);
    return () => window.clearTimeout(timer);
  }, []);

  return slow ? (
    <p className="text-sm text-[var(--ink-secondary)]">
      Still loading. The server can take up to a minute to start after a quiet spell.
    </p>
  ) : null;
}
