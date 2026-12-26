import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Compass, MapPin, Sparkle } from "@phosphor-icons/react/ssr";
import { Brand } from "@/components/layout/brand";
import { buttonClasses } from "@/components/ui/button";
import { HeroEntrance, Reveal } from "@/components/ui/motion-primitives";
import { PublicNav } from "@/components/features/landing/public-nav";
import { CategoryExplorer } from "@/components/features/landing/category-explorer";
import { ExperienceBento } from "@/components/features/landing/experience-bento";
import heroTrailImg from "../../public/images/hero-trail.jpg";
import campingHostImg from "../../public/images/camping-host.jpg";

const howItWorksSteps = [
  {
    number: "01",
    title: "Choose your home town",
    body: "Start in Darjeeling, Kalimpong, Kurseong, Mirik, or Siliguri so Unplan anchors plans around your area.",
    icon: MapPin,
  },
  {
    number: "02",
    title: "Pick what moves you",
    body: "Select the rides, treks, music jams, sports, or coffee meetups you genuinely want to spend time on.",
    icon: Sparkle,
  },
  {
    number: "03",
    title: "Show up in real life",
    body: "Discover local activities hosted by real people nearby as publishing opens in your region.",
    icon: Compass,
  },
];

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  // The member page checks the session itself. This only picks the more useful link.
  const signedIn = (await cookies()).has("__Secure-neon-auth.session_token");
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const siteData = site ? JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "Unplan", url: site }).replace(/</g, "\\u003c") : null;
  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      {siteData && <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: siteData }} />}
      <a className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:m-3 focus:bg-[var(--surface)] focus:p-3" href="#main-content">Skip to content</a>
      <PublicNav />

      <main id="main-content" tabIndex={-1} className="scroll-mt-[calc(4rem+var(--safe-area-top))]">
        {/* Asymmetric Split Hero */}
        <section className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8 lg:pb-24 lg:pt-14">
          <div className="grid min-w-0 items-center gap-6 lg:grid-cols-[1.02fr_1fr] lg:gap-14">
            <div className="flex flex-col items-start">
              <HeroEntrance delay={0}>
                <p className="text-xs font-semibold text-[var(--accent)]">
                  North Bengal and beyond
                </p>
              </HeroEntrance>
              <HeroEntrance delay={0.05}>
                <h1 className="mt-2 text-4xl leading-[1.08] font-bold tracking-[-0.035em] text-[var(--ink)] sm:text-5xl lg:text-[3.5rem]">
                  Life happens when you go out.
                </h1>
              </HeroEntrance>
              <HeroEntrance delay={0.1}>
                <p className="mt-3 max-w-[46ch] text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
                  Discover local experiences, meet like-minded people nearby, and make real-world
                  plans worth remembering.
                </p>
              </HeroEntrance>
              <HeroEntrance delay={0.15} className="mt-5 flex flex-wrap items-center gap-2 sm:mt-8 sm:gap-3">
                <Link
                  href={signedIn ? "/home/discover" : "/explore"}
                  className={buttonClasses({ variant: "primary", size: "lg" })}
                >
                  Discover experiences
                  <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                </Link>
                <Link
                  href="/home/host"
                  className={buttonClasses({ variant: "secondary", size: "lg" })}
                >
                  Host an activity
                </Link>
              </HeroEntrance>
            </div>

            <HeroEntrance delay={0.12}>
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[var(--surface-subtle)]">
                <Image
                  src={heroTrailImg}
                  alt="Four friends walking along a sunlit mountain ridge trail above green tea gardens in Darjeeling"
                  fill
                  priority
                  placeholder="blur"
                  sizes="(max-width: 1024px) 100vw, 48vw"
                  className="object-cover"
                />
              </div>
            </HeroEntrance>
          </div>
        </section>

        {/* Interactive Activity Category Explorer */}
        <CategoryExplorer />

        {/* Asymmetric Local Previews Grid */}
        <ExperienceBento />

        {/* How Unplan Works - Clean Editorial Timeline */}
        <section
          id="how-it-works"
          className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24"
        >
          <Reveal className="max-w-xl">
            <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
              How Unplan works
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
              Built for spontaneous plans and recurring local rituals without algorithms or clutter.
            </p>
          </Reveal>

          <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8">
            {howItWorksSteps.map((step, index) => {
              const Icon = step.icon;
              return (
                <Reveal
                  key={step.number}
                  delay={index * 0.06}
                  className="border-t-2 border-[var(--border-strong)] pt-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold tracking-wider text-[var(--accent)]">
                      {step.number}
                    </span>
                    <Icon className="h-5 w-5 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-xl font-bold tracking-[-0.02em] text-[var(--ink)]">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {step.body}
                  </p>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* Host Your Own Experience */}
        <section className="border-y border-[var(--border)] bg-[var(--surface-subtle)]">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:px-8 lg:py-24">
            <Reveal>
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
                <Image
                  src={campingHostImg}
                  alt="Friends pitching a canvas tent and pouring hot tea at a scenic hillside meadow"
                  fill
                  placeholder="blur"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
              </div>
            </Reveal>

            <Reveal delay={0.08} className="flex flex-col items-start">
              <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
                Ordinary people make the best plans.
              </h2>
              <p className="mt-4 max-w-[46ch] text-base leading-relaxed text-[var(--ink-secondary)]">
                You do not need to be a tour guide or organizer. Open a morning bike loop, invite a
                few neighbours for tea on a meadow ridge, or host a Saturday photo walk.
              </p>
              <div className="mt-7">
                <Link
                  href="/home/host"
                  className={buttonClasses({ variant: "dark", size: "lg" })}
                >
                  Host an activity
                  <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Strong Final Call to Action */}
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <Reveal className="mx-auto flex max-w-2xl flex-col items-center text-center">
            <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-5xl">
              Your next weekend starts outside.
            </h2>
            <p className="mt-4 max-w-[42ch] text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
              Set up your Unplan profile in under two minutes and be ready as local experiences open
              around you.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/auth/register"
                className={buttonClasses({ variant: "primary", size: "lg" })}
              >
                Get started
                <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
              </Link>
              <Link
                href="/auth/login"
                className={buttonClasses({ variant: "secondary", size: "lg" })}
              >
                Sign in
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex flex-col gap-2">
            <Brand />
            <p className="text-sm text-[var(--ink-muted)]">
              Starting in North Bengal, India. Built to connect neighbours anywhere.
            </p>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-6 text-sm font-medium text-[var(--ink-secondary)]">
            <a href="#categories" className="transition-colors hover:text-[var(--ink)]">
              Activities
            </a>
            <a href="#previews" className="transition-colors hover:text-[var(--ink)]">
              Previews
            </a>
            <Link href="/auth/login" className="transition-colors hover:text-[var(--ink)]">
              Sign in
            </Link>
            <Link href="/auth/register" className="transition-colors hover:text-[var(--ink)]">
              Get started
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
