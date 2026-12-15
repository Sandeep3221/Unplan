import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { Brand } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AuthForm, type AuthMode } from "@/components/features/auth-form";
import coffeeMeetupImg from "../../../../public/images/coffee-meetup.jpg";
import musicJamImg from "../../../../public/images/music-jam.jpg";

const validModes: AuthMode[] = ["login", "register", "recover", "reset", "verify"];
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { mode } = await params;
  if (!validModes.includes(mode as AuthMode)) notFound();
  const { next } = await searchParams;

  const authMode = mode as AuthMode;
  const isJoinOrLogin = authMode === "login" || authMode === "register";

  return (
    <div className="grid min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)] lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col justify-between px-4 py-6 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-4">
          <Brand />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
              <span>Home</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto my-8 w-full max-w-[420px] py-4">
          <AuthForm key={authMode} mode={authMode} nextPath={next} />
        </main>

        <footer className="flex items-center justify-between border-t border-[var(--border)] pt-4 text-xs text-[var(--ink-muted)]">
          <span>North Bengal and beyond</span>
          <span>Discover. Connect. Go.</span>
        </footer>
      </div>

      <aside className="hidden p-4 lg:block" aria-hidden="true">
        <div className="relative h-full min-h-[600px] w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)]">
          <Image
            src={isJoinOrLogin ? coffeeMeetupImg : musicJamImg}
            alt=""
            fill
            priority
            placeholder="blur"
            sizes="50vw"
            className="object-cover"
          />
        </div>
      </aside>
    </div>
  );
}
