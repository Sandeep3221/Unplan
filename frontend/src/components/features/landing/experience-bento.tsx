"use client";

import { ExperienceCard, type ExperienceItem } from "@/components/features/experience-card";
import { Reveal } from "@/components/ui/motion-primitives";
import bikeRideImg from "../../../../public/images/bike-ride.jpg";
import musicJamImg from "../../../../public/images/music-jam.jpg";
import coffeeMeetupImg from "../../../../public/images/coffee-meetup.jpg";
import outdoorSportsImg from "../../../../public/images/outdoor-sports.jpg";

const previewExperiences: ExperienceItem[] = [
  {
    id: "kalimpong-ride",
    title: "Pine ridge morning loop",
    category: "Biking",
    town: "Kalimpong",
    description: "An unhurried road and gravel climb at sunrise, followed by roadside chai.",
    image: bikeRideImg,
    imageAlt: "Three cyclists resting along a pine-lined mountain road in Kalimpong",
    isPreview: true,
  },
  {
    id: "mirik-football",
    title: "Hilltop sunset pickup",
    category: "Sports",
    town: "Mirik",
    description: "Friendly small-sided football on local grass before twilight.",
    image: outdoorSportsImg,
    imageAlt: "Young adults playing pickup football on a hilltop ground in Mirik",
    isPreview: true,
  },
  {
    id: "darjeeling-coffee",
    title: "Sketchbook and brew hour",
    category: "Social meetups",
    town: "Darjeeling",
    description: "An open table for drawing, reading, and getting to know neighbours over coffee.",
    image: coffeeMeetupImg,
    imageAlt: "Friends gathered around a sunlit wooden cafe table with coffee and sketchbooks",
    isPreview: true,
  },
  {
    id: "kurseong-jam",
    title: "Veranda acoustic evening",
    category: "Music",
    town: "Kurseong",
    description: "Bring an instrument or a song to share as evening mist settles over the valley.",
    image: musicJamImg,
    imageAlt: "Friends playing acoustic guitar on a wooden hillside veranda",
    isPreview: true,
  },
];

export function ExperienceBento() {
  return (
    <section id="previews" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <Reveal className="max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">
          Illustrative previews
        </p>
        <h2 className="mt-2.5 text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
          Made for real life nearby.
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
          Starting in North Bengal towns and expanding outward. Live published activities will
          appear inside Discover once hosting opens.
        </p>
      </Reveal>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-12">
        <Reveal className="md:col-span-7" delay={0.04}>
          <ExperienceCard
            item={previewExperiences[0]}
            aspectClass="aspect-[16/10]"
            className="h-full"
          />
        </Reveal>
        <Reveal className="md:col-span-5" delay={0.08}>
          <ExperienceCard
            item={previewExperiences[1]}
            aspectClass="aspect-[4/3]"
            className="h-full"
          />
        </Reveal>
        <Reveal className="md:col-span-5" delay={0.12}>
          <ExperienceCard
            item={previewExperiences[2]}
            aspectClass="aspect-[4/3]"
            className="h-full"
          />
        </Reveal>
        <Reveal className="md:col-span-7" delay={0.16}>
          <ExperienceCard
            item={previewExperiences[3]}
            aspectClass="aspect-[16/10]"
            className="h-full"
          />
        </Reveal>
      </div>
    </section>
  );
}
