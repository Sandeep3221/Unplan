import Link from "next/link";

export function Brand({
  href = "/",
  className = "",
}: {
  href?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="Unplan home"
      className={`group inline-flex items-center gap-2.5 text-[var(--ink)] transition-opacity hover:opacity-90 ${className}`}
    >
      <span
        aria-hidden="true"
        className="relative flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
      >
        {/* Minimalist geometric horizon and trail wayfinder emblem */}
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none">
          <path
            d="M5 7.5v5a7 7 0 0 0 14 0v-5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="12" cy="7.5" r="2" fill="currentColor" />
        </svg>
      </span>
      <span className="text-[1.35rem] font-extrabold tracking-[-0.045em] leading-none">
        unplan
      </span>
    </Link>
  );
}
