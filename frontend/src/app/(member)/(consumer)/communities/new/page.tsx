"use client";

import { useMemberProfile } from "@/hooks/member-queries";
import { CommunityCreateForm } from "@/components/features/community-create-form";

export default function Page() {
  const { data: profile } = useMemberProfile();
  return profile ? <CommunityCreateForm profile={profile} /> : null;
}
