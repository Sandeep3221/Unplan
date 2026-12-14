"use client";

import { ExperienceBrowser } from "@/components/features/experience-browser";
import type { Profile } from "@/types/profile";

export function MemberExplore({ profile }: { profile: Profile }) {
  return <ExperienceBrowser mode="explore" profile={profile} />;
}
