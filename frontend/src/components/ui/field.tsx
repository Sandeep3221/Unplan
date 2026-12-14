"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  errorText?: string;
}

export const inputBaseClasses =
  "w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors duration-150 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)] disabled:cursor-not-allowed disabled:bg-[var(--surface-subtle)] disabled:opacity-70";

export function Field({
  label,
  helperText,
  errorText,
  type = "text",
  className = "",
  id,
  ...props
}: FieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = helperText ? `${inputId}-helper` : undefined;
  const errorId = errorText ? `${inputId}-error` : undefined;
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === "password";
  const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

  const describedBy =
    [props["aria-describedby"], errorId, helperId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-sm font-semibold text-[var(--ink)]">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={resolvedType}
          aria-invalid={Boolean(errorText) || undefined}
          aria-describedby={describedBy}
          className={`${inputBaseClasses} ${isPassword ? "pr-11" : ""} ${
            errorText ? "border-[var(--danger)] focus:border-[var(--danger)]" : ""
          } ${className}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            {showPassword ? (
              <EyeSlash className="h-4 w-4" weight="regular" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" weight="regular" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {helperText && (
        <p id={helperId} className="text-xs leading-relaxed text-[var(--ink-muted)]">
          {helperText}
        </p>
      )}
      {errorText && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--danger)]">
          {errorText}
        </p>
      )}
    </div>
  );
}
