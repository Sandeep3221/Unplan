"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { List, X } from "@phosphor-icons/react";
import { ApiWarmup } from "@/components/layout/api-warmup";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { buttonClasses } from "@/components/ui/button";
import { Z_INDEX } from "@/lib/z-index";

export function PublicNav() {
  const menuButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <header
      style={{ zIndex: Z_INDEX.stickyHeader }}
      className="sticky top-0 border-b border-[var(--border)] bg-[var(--canvas)] pt-(--safe-area-top)"
    >
      <ApiWarmup />
      <div className="mx-auto flex min-h-14 max-w-7xl md:min-h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Brand className="min-h-11 shrink-0" />

        <nav aria-label="Main navigation" className="hidden items-center gap-7 md:flex">
          <Link
            href="/explore"
            className="text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
          >
            Explore plans
          </Link>
          <Link
            href="/#categories"
            className="text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
          >
            Activities
          </Link>
          <Link
            href="/#previews"
            className="text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
          >
            Previews
          </Link>
          <Link
            href="/#how-it-works"
            className="text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
          >
            How it works
          </Link>
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          <Link href="/auth/login" className={buttonClasses({ variant: "ghost", size: "sm" })}>
            Sign in
          </Link>
          <Link href="/auth/register" className={buttonClasses({ variant: "primary", size: "sm" })}>
            Get started
          </Link>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            ref={menuButton}
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-controls="mobile-public-menu"
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-[var(--surface-subtle)] text-[var(--ink)]"
          >
            {open ? (
              <X className="h-5 w-5" weight="regular" aria-hidden="true" />
            ) : (
              <List className="h-5 w-5" weight="regular" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div
          hidden={!open}
          id="mobile-public-menu"
          className="max-h-[calc(100dvh-3.5rem-var(--safe-area-top))] overflow-y-auto overscroll-contain border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 md:hidden"
        >
          <nav aria-label="Mobile navigation" className="grid gap-1">
            <Link
              href="/explore"
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              Explore plans
            </Link>
            <Link
              href="/#categories"
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              Activities
            </Link>
            <Link
              href="/#previews"
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              Previews
            </Link>
            <Link
              href="/#how-it-works"
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              How it works
            </Link>
            <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-3">
              <Link
                href="/auth/login"
                onClick={() => setOpen(false)}
                className={buttonClasses({ variant: "secondary", size: "md", className: "w-full" })}
              >
                Sign in
              </Link>
              <Link
                href="/auth/register"
                onClick={() => setOpen(false)}
                className={buttonClasses({ variant: "primary", size: "md", className: "w-full" })}
              >
                Get started
              </Link>
            </div>
          </nav>
      </div>
    </header>
  );
}
