"use client";

import type { ComponentType } from "react";
import {
  Barbell,
  Bicycle,
  Camera,
  Coffee,
  Compass,
  Cpu,
  ForkKnife,
  HandHeart,
  Mountains,
  MusicNotes,
  PaintBrush,
  SoccerBall,
  Sparkle,
  Tent,
  Ticket,
  UsersThree,
} from "@phosphor-icons/react";
import type { IconProps } from "@phosphor-icons/react";

const iconByName: Record<string, ComponentType<IconProps>> = {
  biking: Bicycle,
  "bike-rides": Bicycle,
  trekking: Mountains,
  "trail-walks": Mountains,
  adventure: Mountains,
  music: MusicNotes,
  "jam-sessions": MusicNotes,
  camping: Tent,
  photography: Camera,
  travel: Compass,
  sports: SoccerBall,
  "outdoor-sports": SoccerBall,
  fitness: Barbell,
  technology: Cpu,
  food: ForkKnife,
  "coffee-meetups": Coffee,
  workshops: PaintBrush,
  "local-events": Ticket,
  volunteering: HandHeart,
  "social-meetups": UsersThree,
  "local-meetups": UsersThree,
};

export function InterestIcon({
  name,
  className = "h-4 w-4 shrink-0",
}: {
  name: string;
  className?: string;
}) {
  const key = name.trim().toLowerCase().replace(/\s+/g, "-");
  const IconComponent = iconByName[key] ?? Sparkle;
  return <IconComponent className={className} weight="regular" aria-hidden="true" />;
}
