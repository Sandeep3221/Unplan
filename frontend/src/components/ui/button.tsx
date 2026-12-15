import type { ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "dark" | "danger";
type ButtonSize = "md" | "sm" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
  secondary?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] shadow-sm",
  dark:
    "bg-[var(--ink)] text-[var(--canvas)] hover:opacity-90 shadow-sm",
  secondary:
    "bg-[var(--surface)] text-[var(--ink)] border border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]",
  ghost:
    "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]",
  danger:
    "bg-[var(--danger)] text-[var(--danger-ink)] hover:opacity-90",
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 py-2 text-sm md:min-h-9",
  md: "min-h-11 px-4 py-2 text-sm",
  lg: "min-h-12 px-5 py-2 text-[15px]",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return [
    "inline-flex max-w-full items-center justify-center gap-2 rounded-xl text-center leading-snug font-semibold [&>svg]:shrink-0",
    "transition-[background-color,border-color,color,transform,opacity] duration-200 ease-out",
    "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55",
    variantStyles[variant],
    sizeStyles[size],
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export function Button({
  busy,
  secondary,
  variant,
  size = "md",
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  const resolvedVariant = variant ?? (secondary ? "secondary" : "primary");
  return (
    <button
      {...props}
      className={buttonClasses({ variant: resolvedVariant, size, className })}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {children}
    </button>
  );
}
