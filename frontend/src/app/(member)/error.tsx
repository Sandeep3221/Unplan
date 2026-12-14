"use client";

import Link from "next/link";
import { ArrowCounterClockwise, WarningCircle } from "@phosphor-icons/react";
import { Brand } from "@/components/layout/brand";
import { buttonClasses } from "@/components/ui/button";

export default function MemberError({ reset }: { reset: () => void }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--canvas)] px-4 py-6 text-[var(--ink)] sm:px-8">
      <header className="mx-auto w-full max-w-7xl">
        <Brand />
      </header>
      <main className="mx-auto my-auto w-full max-w-md py-12">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--danger-soft)] text-[var(--danger)]">
            <WarningCircle className="h-6 w-6" weight="fill" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)]">
            Unable to open your account.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            We could not reach the authentication service right now. Try again in a moment.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Try again</span>
            </button>
            <Link href="/" className={buttonClasses({ variant: "secondary", size: "md" })}>
              Back home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
