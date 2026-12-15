"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "@phosphor-icons/react";

type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function subscribeTheme(callback: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  media.addEventListener("change", callback);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", callback);
  };
}

export function ThemeToggle({ className = "", showLabel = false }: { className?: string; showLabel?: boolean }) {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, readTheme, () => "light");
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      className={`inline-flex items-center text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] ${
        showLabel
          ? "min-h-11 gap-2.5 rounded-lg text-sm font-medium"
          : "size-11 justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] md:size-9"
      } ${className}`}
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4" weight="regular" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" weight="regular" aria-hidden="true" />
      )}
      {showLabel && label}
    </button>
  );
}
