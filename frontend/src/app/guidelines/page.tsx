import Link from "next/link";
import { ArrowLeft, MapPin, ShieldCheck, UsersThree, WarningCircle } from "@phosphor-icons/react/ssr";
import { Brand } from "@/components/layout/brand";

export default function GuidelinesPage() {
  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)] px-4 py-4 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <Brand />
          <Link
            href="/home/discover"
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Back to Unplan</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
          Community & Safety Guidelines
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
          Meeting locals safely on Unplan
        </h1>
        <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
          Unplan connects people around shared real-world activities and local clubs. Because in-person meetups involve meeting people you may not know yet, everyone shares responsibility for honest listings, respectful behaviour, and personal safety.
        </p>

        <div className="mt-8 flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" weight="fill" aria-hidden="true" />
          <div className="grid gap-1.5 text-sm text-[var(--ink-secondary)]">
            <h2 className="font-bold text-[var(--ink)]">Personal safety disclaimer</h2>
            <p className="leading-relaxed">
              Unplan does not perform background checks or verify individual hosts, and cannot guarantee the safety or conduct of participants. Always make appropriate personal safety arrangements when meeting strangers, including meeting in well-lit public places, letting a trusted friend or family member know your plans, arranging your own transport, and leaving if a situation feels uncomfortable.
            </p>
          </div>
        </div>

        <div className="mt-8 divide-y divide-[var(--border)] border-t border-[var(--border)]">
          <section className="grid gap-2.5 py-6">
            <div className="flex items-center gap-2 text-base font-bold text-[var(--ink)]">
              <MapPin className="h-5 w-5 text-[var(--accent)]" weight="regular" aria-hidden="true" />
              <h2>Honest plans and accurate locations</h2>
            </div>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              List accurate start times, capacities, requirements, and destinations. Never publish misleading titles, spam links, unauthorized commercial solicitations, or someone else&apos;s private residential address.
            </p>
          </section>

          <section className="grid gap-2.5 py-6">
            <div className="flex items-center gap-2 text-base font-bold text-[var(--ink)]">
              <UsersThree className="h-5 w-5 text-[var(--accent)]" weight="regular" aria-hidden="true" />
              <h2>Respectful conduct in chats and clubs</h2>
            </div>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              Harassment, intimidation, discrimination, impersonation, doxxing, and repeated unwanted messaging after rejection or removal are not tolerated. Respect host decisions, club guidelines, and other members&apos; boundaries.
            </p>
          </section>

          <section className="grid gap-2.5 py-6">
            <div className="flex items-center gap-2 text-base font-bold text-[var(--ink)]">
              <ShieldCheck className="h-5 w-5 text-[var(--accent)]" weight="regular" aria-hidden="true" />
              <h2>Reporting, blocking, and moderation appeals</h2>
            </div>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              You can block another member at any time from their profile or direct chat, or report unsafe profiles, experiences, communities, posts, comments, or messages directly in the app. Platform staff review reports and never rely on automated mass-reporting alone to suspend accounts. If a moderation decision affects your account or content, you can review the reason and submit an appeal in your{" "}
              <Link href="/safety" className="font-semibold text-[var(--accent)] hover:underline">
                Safety Centre
              </Link>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
