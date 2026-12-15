"use client";

import { useMemberProfile } from "@/hooks/member-queries";
import { MemberDiscover } from "@/components/features/member-discover";

export default function Page() {
  const { data: profile } = useMemberProfile();
  return profile ? <MemberDiscover profile={profile} /> : null;
}
