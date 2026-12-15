"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, CheckCircle, GoogleLogo, WarningCircle } from "@phosphor-icons/react";
import { authClient } from "@/lib/auth/client";
import { announceAuthSessionChange } from "@/lib/auth/token";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export const titles = {
  login: "Welcome back.",
  register: "Create your Unplan account.",
  verify: "Verify your email.",
  recover: "Reset your password.",
  reset: "Choose a new password.",
};

const subtitles: Record<AuthMode, string> = {
  login: "Sign in to discover activities and manage your profile.",
  register: "Join local explorers across North Bengal and beyond.",
  verify: "Enter the verification code sent to your inbox.",
  recover: "Enter your account email to receive a one-time reset code.",
  reset: "Enter the reset code from your email and choose a new password.",
};

export type AuthMode = keyof typeof titles;

interface FeedbackState {
  tone: "error" | "success";
  text: string;
}

function safeReturnPath(nextPath?: string): string {
  if (
    nextPath &&
    nextPath.startsWith("/") &&
    !nextPath.startsWith("//") &&
    !/[\\\u0000-\u001f\u007f]/.test(nextPath) &&
    !nextPath.includes("://") &&
    !nextPath.startsWith("/auth")
  ) {
    return nextPath;
  }
  return "/home/discover";
}

export function AuthForm({ mode, nextPath }: { mode: AuthMode; nextPath?: string }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [email, setEmail] = useState("");
  const [stage, setStage] = useState<AuthMode>(mode);
  const destination = safeReturnPath(nextPath);
  const nextQuery = destination !== "/home/discover" ? `?next=${encodeURIComponent(destination)}` : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const callbackURL = location.origin + destination;

    try {
      if (stage === "register") {
        const result = await authClient.signUp.email({
          email,
          password,
          name: String(data.get("name")),
          callbackURL,
        });
        if (result.error) {
          throw Error("Registration could not be completed. Check your details or sign in.");
        }
        if (result.data?.token && result.data.user.emailVerified) {
          announceAuthSessionChange();
          router.replace(destination);
          router.refresh();
          return;
        }
        setStage("verify");
        setFeedback({ tone: "success", text: "Check your inbox for a verification code." });
      } else if (stage === "login") {
        const result = await authClient.signIn.email({ email, password, callbackURL });
        if (result.error) {
          throw Error("Sign-in failed. Check your details and verify your email.");
        }
        announceAuthSessionChange();
        router.replace(destination);
        router.refresh();
      } else if (stage === "verify") {
        const result = await authClient.emailOtp.verifyEmail({
          email,
          otp: String(data.get("otp")),
        });
        if (result.error) {
          throw Error("Unable to verify that code. Request another or try again.");
        }
        if (result.data?.token) {
          announceAuthSessionChange();
          router.replace(destination);
        } else {
          setStage("login");
        }
        setFeedback({ tone: "success", text: "Your email is verified." });
      } else if (stage === "recover") {
        const result = await fetch("/api/auth/email-otp/request-password-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        if (!result.ok) throw Error("Unable to request a reset code. Please try again.");
        setStage("reset");
        setFeedback({
          tone: "success",
          text: "If the email is registered, a reset code is on its way.",
        });
      } else {
        const result = await authClient.emailOtp.resetPassword({
          email,
          otp: String(data.get("otp")),
          password,
        });
        if (result.error) {
          throw Error("The reset failed. Check the code or request a new one.");
        }
        announceAuthSessionChange();
        setStage("login");
        setFeedback({
          tone: "success",
          text: "Your password has been changed. Sign in to continue.",
        });
      }
    } catch (error) {
      setFeedback({
        tone: "error",
        text:
          error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : "Unable to connect. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (!email) {
      setFeedback({ tone: "error", text: "Enter your email address first." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      setFeedback(
        result.error
          ? { tone: "error", text: "Unable to send a code. Try again." }
          : { tone: "success", text: "Check your inbox for a new code." }
      );
    } catch {
      setFeedback({ tone: "error", text: "Unable to connect. Try again." });
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: location.origin + destination,
      });
      if (result.error) throw Error();
    } catch {
      setFeedback({ tone: "error", text: "Google sign-in is unavailable." });
    } finally {
      setBusy(false);
    }
  }

  const buttonLabel = {
    login: "Sign in",
    register: "Create account",
    verify: "Verify email",
    recover: "Email me a code",
    reset: "Save new password",
  }[stage];

  const showGoogle =
    process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true" &&
    (stage === "register" || stage === "login");

  return (
    <AnimatePresence mode="wait">
      <motion.section
        key={stage}
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        aria-labelledby="auth-heading"
        className="grid min-w-0 gap-5"
      >
        <div className="grid gap-2">
          <h1
            id="auth-heading"
            className="text-2xl leading-tight font-bold tracking-tight text-[var(--ink)] sm:text-4xl"
          >
            {titles[stage]}
          </h1>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-[15px]">
            {subtitles[stage]}
          </p>
        </div>

        {showGoogle && (
          <div className="grid gap-5">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={google}
              busy={busy}
              className="w-full"
            >
              <GoogleLogo className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Continue with Google</span>
            </Button>
            <div className="relative flex items-center justify-center">
              <div className="absolute inset-x-0 top-1/2 border-t border-[var(--border)]" />
              <span className="relative bg-[var(--canvas)] px-3 text-xs font-medium text-[var(--ink-muted)]">
                or with email
              </span>
            </div>
          </div>
        )}

        <form onSubmit={submit} className="grid gap-4">
          {stage === "register" && (
            <Field
              label="Full name"
              name="name"
              autoComplete="name"
              placeholder="Aarav Rai"
              maxLength={80}
              required
            />
          )}

          <Field
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          {(stage === "reset" || stage === "verify") && (
            <Field
              label={stage === "reset" ? "Reset code" : "Verification code"}
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Enter 6-digit code"
              required
            />
          )}

          {(stage === "register" || stage === "login" || stage === "reset") && (
            <div className="grid gap-1.5">
              <Field
                label={stage === "reset" ? "New password" : "Password"}
                name="password"
                autoComplete={stage === "login" ? "current-password" : "new-password"}
                type="password"
                placeholder={stage === "login" ? "Enter your password" : "At least 8 characters"}
                minLength={stage === "login" ? 1 : 8}
                helperText={
                  stage === "login" ? undefined : "Use at least 8 characters for your account."
                }
                required
              />
              {stage === "login" && (
                <div className="flex justify-end">
                  <Link
                    href="/auth/recover"
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent)]"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}
            </div>
          )}

          {feedback && (
            <div
              role={feedback.tone === "error" ? "alert" : "status"}
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-medium ${
                feedback.tone === "error"
                  ? "border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]"
                  : "border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]"
              }`}
            >
              {feedback.tone === "error" ? (
                <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
              ) : (
                <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" busy={busy} className="mt-1 w-full">
            <span>{busy ? "Please wait..." : buttonLabel}</span>
            {!busy && <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />}
          </Button>
        </form>

        <nav
          aria-label="Account options"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5 text-sm"
        >
          {stage === "login" && (
            <>
              <span className="text-[var(--ink-secondary)]">
                New to Unplan?{" "}
                <Link
                  href={`/auth/register${nextQuery}`}
                  className="font-semibold text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent)]"
                >
                  Create an account
                </Link>
              </span>
              <Link
                href={`/auth/verify${nextQuery}`}
                className="font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
              >
                Verify email
              </Link>
            </>
          )}

          {stage !== "login" && (
            <span className="text-[var(--ink-secondary)]">
              Already have an account?{" "}
              <Link
                href={`/auth/login${nextQuery}`}
                className="font-semibold text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent)]"
              >
                Sign in
              </Link>
            </span>
          )}

          {stage === "verify" && (
            <button
              type="button"
              onClick={resendCode}
              disabled={busy}
              className="font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)] disabled:opacity-50"
            >
              Resend code
            </button>
          )}

          {stage === "reset" && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setStage("recover");
              }}
              className="font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
            >
              Request another code
            </button>
          )}
        </nav>
      </motion.section>
    </AnimatePresence>
  );
}
