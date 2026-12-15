"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { motion } from "motion/react";

type ModalProps = ComponentProps<typeof motion.dialog> & { onDismiss: () => void };

// The top layer supplies focus containment, Escape and isolation from sticky page controls.
export function Modal({ onDismiss, className, children, ...props }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected && !document.querySelector("dialog[open]")) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <motion.dialog
      {...props}
      ref={dialogRef}
      data-app-modal=""
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
      className={`fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overscroll-contain border-0 text-[var(--ink)] ${className ?? ""}`}
    >
      {children}
    </motion.dialog>
  );
}
