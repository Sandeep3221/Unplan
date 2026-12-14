"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export const titles = {
  login: "Welcome back.", register: "Find your people.", verify: "Verify your email.",
  recover: "Reset your password.", reset: "Choose a new password.",
};
export type AuthMode = keyof typeof titles;

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [stage, setStage] = useState(mode);
  const destination = "/home/discover";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const callbackURL = location.origin + destination;
    try {
      if (stage === "register") {
        const result = await authClient.signUp.email({ email, password, name: String(data.get("name")), callbackURL });
        if (result.error) throw Error("Registration could not be completed. Check your details or sign in.");
        if (result.data?.token && result.data.user.emailVerified) { router.replace(destination); router.refresh(); return; }
        setStage("verify");
        setMessage("Check your inbox for a verification code.");
      } else if (stage === "login") {
        const result = await authClient.signIn.email({ email, password, callbackURL });
        if (result.error) throw Error("Sign-in failed. Check your details and verify your email.");
        router.replace(destination);
        router.refresh();
      } else if (stage === "verify") {
        const result = await authClient.emailOtp.verifyEmail({ email, otp: String(data.get("otp")) });
        if (result.error) throw Error("Unable to verify that code. Request another or try again.");
        if (result.data?.token) router.replace(destination);
        else setStage("login");
        setMessage("Your email is verified.");
      } else if (stage === "recover") {
        const result = await fetch("/api/auth/email-otp/request-password-reset", {
          method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({ email }),
        });
        if (!result.ok) throw Error("Unable to request a reset code. Please try again.");
        setStage("reset");
        setMessage("If the email is registered, a reset code is on its way.");
      } else {
        const result = await authClient.emailOtp.resetPassword({ email, otp: String(data.get("otp")), password });
        if (result.error) throw Error("The reset failed. Check the code or request a new one.");
        setStage("login");
        setMessage("Your password has been changed. Sign in to continue.");
      }
    } catch (error) {
      setMessage(error instanceof Error && !(error instanceof TypeError) ? error.message : "Unable to connect. Try again.");
    } finally { setBusy(false); }
  }
  async function resendCode() {
    if (!email) { setMessage("Enter your email address first."); return; }
    setBusy(true);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
      setMessage(result.error ? "Unable to send a code. Try again." : "Check your inbox for a new code.");
    } catch { setMessage("Unable to connect. Try again."); }
    finally { setBusy(false); }
  }
  async function google() {
    setBusy(true);
    try {
      const result = await authClient.signIn.social({ provider: "google", callbackURL: location.origin + destination });
      if (result.error) throw Error();
    } catch { setMessage("Google sign-in is unavailable."); }
    finally { setBusy(false); }
  }
  const button = { login: "Sign in", register: "Create account", verify: "Verify email",
    recover: "Email me a code", reset: "Save new password" }[stage];
  return <section className="form-panel">
    <h1>{titles[stage]}</h1>
    <p>{stage === "register" ? "Join the local community in North Bengal." : stage === "recover" ? "Enter your account email to receive a reset code." : stage === "verify" ? "Enter the verification code from your inbox." : null}</p>
    <form onSubmit={submit} className="stack">
      {stage === "register" && <Field label="Name" name="name" autoComplete="name" maxLength={80} required />}
      <Field label="Email address" name="email" type="email" autoComplete="email" value={email}
        onChange={e => setEmail(e.target.value)} required />
      {(stage === "reset" || stage === "verify") && <Field label={stage === "reset" ? "Reset code" : "Verification code"} name="otp" inputMode="numeric" autoComplete="one-time-code" required />}
      {["register","login","reset"].includes(stage) && <Field label={stage === "reset" ? "New password" : "Password"} name="password"
        autoComplete={stage === "login" ? "current-password" : "new-password"} type="password" minLength={stage === "login" ? 1 : 8} required />}
      {stage === "login" && <Link href="/auth/recover">Forgot password?</Link>}
      <Button busy={busy}>{busy ? "Please wait…" : button}</Button>
      <p role="status">{message}</p>
    </form>
    {process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true" && ["register","login"].includes(stage) &&
      <Button secondary onClick={google} busy={busy}>Continue with Google</Button>}
    <nav className="auth-links" aria-label="Account options">
      {stage === "verify" && <button onClick={resendCode} disabled={busy}>Resend code</button>}
      {stage !== "login" && <Link href="/auth/login">Sign in</Link>}
      {stage === "login" && <><Link href="/auth/register">Create an account</Link><Link href="/auth/verify">Verify email</Link></>}
      {stage === "reset" && <button onClick={() => setStage("recover")}>Request another code</button>}
    </nav>
  </section>;
}
