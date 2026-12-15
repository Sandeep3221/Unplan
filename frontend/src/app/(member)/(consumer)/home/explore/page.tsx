"use client";

import { useMemberProfile } from "@/hooks/member-queries";
import { MemberExplore } from "@/components/features/member-explore";

export default function Page() {
  const { data: profile } = useMemberProfile();
  return profile ? <MemberExplore profile={profile} /> : null;
}
