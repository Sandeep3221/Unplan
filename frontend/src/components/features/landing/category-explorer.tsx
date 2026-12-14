"use client";

import { useState } from "react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, MapPin } from "@phosphor-icons/react";
import { InterestIcon } from "@/lib/interests";
import heroTrailImg from "../../../../public/images/hero-trail.jpg";
import bikeRideImg from "../../../../public/images/bike-ride.jpg";
import musicJamImg from "../../../../public/images/music-jam.jpg";
import coffeeMeetupImg from "../../../../public/images/coffee-meetup.jpg";
import campingHostImg from "../../../../public/images/camping-host.jpg";
import outdoorSportsImg from "../../../../public/images/outdoor-sports.jpg";

interface CategoryPreview {
  id: string;
  label: string;
  town: string;
  title: string;
  summary: string;
  image: StaticImageData;
  alt: string;
}

const categories: CategoryPreview[] = [
  {
    id: "trail-walks",
    label: "Trail walks",
    town: "Darjeeling",
    title: "Early light above the tea gardens",
    summary:
      "Unplan connects small walking groups for ridge loops, heritage paths, and unhurried Sunday mornings outdoors.",
    image: heroTrailImg,
    alt: "Friends walking together on a sunlit mountain ridge above tea gardens",
  },
  {
    id: "bike-rides",
    label: "Bike rides",
    town: "Kalimpong",
    title: "Dawn climbs through pine-lined roads",
    summary:
      "Find riding partners who match your pace for weekend climbs, valley descents, and roadside chai stops.",
    image: bikeRideImg,
    alt: "Three cyclists taking a break by a misty pine-lined hill road",
  },
  {
    id: "jam-sessions",
    label: "Jam sessions",
    town: "Kurseong",
    title: "Open chords on a hillside veranda",
    summary:
      "Bring an acoustic guitar, cajon, or simply listen along as local musicians gather after sunset.",
    image: musicJamImg,
    alt: "Friends playing guitar and singing on a wooden veranda at twilight",
  },
  {
    id: "coffee-meetups",
    label: "Coffee meetups",
    town: "Siliguri",
    title: "Slow mornings with good conversation",
    summary:
      "Sketchbook sessions, book swaps, and easy neighborhood table meetups hosted in sunlit local cafes.",
    image: coffeeMeetupImg,
    alt: "Friends chatting and laughing over coffee and sketchbooks in a sunlit cafe",
  },
  {
    id: "camping",
    label: "Camping",
    town: "North Bengal foothills",
    title: "Overnight camps in open meadows",
    summary:
      "Pitch tents before dusk, brew hot kettle tea outdoors, and share quiet campfires with fellow explorers.",
    image: campingHostImg,
    alt: "Outdoor enthusiasts setting up a canvas tent and pouring tea at a hillside meadow",
  },
  {
    id: "outdoor-sports",
    label: "Outdoor sports",
    town: "Mirik",
    title: "Evening pickup matches on local grounds",
    summary:
      "Organize casual football, badminton, or frisbee games whenever a few neighbours are free to play.",
    image: outdoorSportsImg,
    alt: "Young adults playing a sunset pickup football match on a hilltop grass field",
  },
];

export function CategoryExplorer() {
  const [activeId, setActiveId] = useState("jam-sessions");
  const reduce = useReducedMotion();
  const active = categories.find((item) => item.id === activeId) ?? categories[0];

  return (
    <section id="categories" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="max-w-2xl">
        <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
          Every kind of plan, shaped by the people who show up.
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
          Explore the activity formats coming to Unplan. Select a category to preview what local
          members will host.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Activity categories"
        className="mt-8 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {categories.map((item) => {
          const selected = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveId(item.id)}
              className={`relative inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors duration-200 active:scale-[0.98] ${
                selected
                  ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              }`}
            >
              <InterestIcon
                name={item.label}
                className={`h-4 w-4 ${selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"}`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            role="tabpanel"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="grid items-center lg:grid-cols-[1.2fr_1fr]"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-subtle)] lg:aspect-[4/3]">
              <Image
                src={active.image}
                alt={active.alt}
                fill
                placeholder="blur"
                sizes="(max-width: 1024px) 100vw, 55vw"
                className="object-cover"
              />
            </div>
            <div className="flex flex-col justify-center gap-4 p-6 sm:p-10">
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
                  <InterestIcon name={active.label} className="h-4 w-4" />
                  {active.label}
                </span>
                <span aria-hidden="true">-</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                  {active.town}
                </span>
              </div>
              <h3 className="text-2xl font-bold tracking-[-0.025em] text-[var(--ink)] sm:text-3xl">
                {active.title}
              </h3>
              <p className="text-base leading-relaxed text-[var(--ink-secondary)]">
                {active.summary}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  Illustrative format preview
                </span>
                <Link
                  href="/auth/register"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
                >
                  Create your profile
                  <ArrowRight className="h-4 w-4" weight="regular" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
