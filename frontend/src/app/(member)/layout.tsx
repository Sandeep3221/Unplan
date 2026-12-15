import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { WarningCircle } from "@phosphor-icons/react/ssr";
import { auth } from "@/lib/auth/server";
import { Brand } from "@/components/layout/brand";
import { buttonClasses } from "@/components/ui/button";
import { MemberSession } from "@/components/features/member-session";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function MemberLayout({ children }: { children: ReactNode }) {
  await connection();
  if (!auth) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-[var(--canvas)] px-4 py-6 text-[var(--ink)] sm:px-8">
        <header className="mx-auto w-full max-w-7xl">
          <Brand />
        </header>
        <main className="mx-auto my-auto w-full max-w-md py-12">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-card)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <WarningCircle className="h-6 w-6" weight="fill" aria-hidden="true" />
            </div>
            <h1 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)]">
              Sign-in is temporarily unavailable.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              Authentication configuration is missing or offline. Return to the home page and try
              again later.
            </p>
            <div className="mt-6">
              <Link href="/" className={buttonClasses({ variant: "secondary", size: "md" })}>
                Back home
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }
  const { data, error } = await auth.getSession();
  if (error && Number(error.status) >= 500) throw Error("Authentication service unavailable");
  if (!data?.user) redirect("/auth/login");
  if (!data.user.emailVerified) redirect("/auth/verify");
  if (!data.session) redirect("/auth/login");
  return <MemberSession key={data.session.id} userId={data.user.id} sessionId={data.session.id}>{children}</MemberSession>;
}
