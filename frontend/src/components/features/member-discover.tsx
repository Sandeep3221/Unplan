"use client";

import { ExperienceBrowser } from "@/components/features/experience-browser";
import type { Profile } from "@/types/profile";

export function MemberDiscover({ profile }: { profile: Profile }) {
  return <ExperienceBrowser mode="discover" profile={profile} />;
}
