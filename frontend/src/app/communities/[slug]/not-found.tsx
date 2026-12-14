import Link from "next/link";
import { UsersThree } from "@phosphor-icons/react/ssr";
import { PublicNav } from "@/components/features/landing/public-nav";
import { buttonClasses } from "@/components/ui/button";

export default function CommunityNotFound() {
  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <PublicNav />
      <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <UsersThree className="h-7 w-7" weight="regular" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)]">
          Community not found
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
          This community link may be incorrect or the club is unavailable.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/home/communities"
            className={buttonClasses({ variant: "primary", size: "md" })}
          >
            Browse communities
          </Link>
          <Link href="/" className={buttonClasses({ variant: "secondary", size: "md" })}>
            Back home
          </Link>
        </div>
      </main>
    </div>
  );
}
