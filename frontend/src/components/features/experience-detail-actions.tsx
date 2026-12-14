"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, ShareNetwork } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { formatExperienceScheduleRange } from "@/lib/date-time";

export function ExperienceShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // Fall back to clipboard when Web Share is dismissed or unsupported.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked; no-op.
    }
  }

  return (
    <Button type="button" variant="secondary" size="md" onClick={share}>
      {copied ? (
        <>
          <Check className="h-4 w-4 text-[var(--success)]" weight="bold" aria-hidden="true" />
          <span>Link copied</span>
        </>
      ) : (
        <>
          <ShareNetwork className="h-4 w-4" weight="regular" aria-hidden="true" />
          <span>Share</span>
        </>
      )}
    </Button>
  );
}

const subscribeNoop = () => () => {};

export function LocalScheduleText({
  startsAt,
  endsAt,
}: {
  startsAt: string | null;
  endsAt: string | null;
}) {
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  if (!hydrated) {
    return <span>{startsAt ? new Date(startsAt).toUTCString() : "Schedule not set"}</span>;
  }
  return <span>{formatExperienceScheduleRange(startsAt, endsAt)}</span>;
}
