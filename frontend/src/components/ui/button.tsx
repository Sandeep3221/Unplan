import type { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
  secondary?: boolean;
}

export function Button({ busy, secondary, disabled, children, ...props }: ButtonProps) {
  return <button {...props} className={secondary ? "button secondary" : "button"}
    disabled={disabled || busy} aria-busy={busy}>{children}</button>;
}
