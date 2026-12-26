"use client";

import Link from "next/link";
import { ArrowCounterClockwise, WarningCircle } from "@phosphor-icons/react";
import { Brand } from "@/components/layout/brand";
import { buttonClasses } from "@/components/ui/button";

export default function PublicPageError({ retry }: { retry: () => void }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--canvas)] px-4 py-6 text-[var(--ink)] sm:px-8">
      <header className="mx-auto w-full max-w-7xl">
        <Brand />
      </header>
      <main className="mx-auto my-auto w-full max-w-md py-12">
        <WarningCircle className="size-8 text-[var(--danger)]" weight="fill" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold tracking-tight">This page did not load</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          The server is not answering right now. It is usually back within a minute.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => retry()} className={buttonClasses({ variant: "primary" })}>
            <ArrowCounterClockwise className="size-4" weight="bold" aria-hidden="true" />
            <span>Try again</span>
          </button>
          <Link href="/" className={buttonClasses({ variant: "secondary" })}>
            Back home
          </Link>
        </div>
      </main>
    </div>
  );
}
