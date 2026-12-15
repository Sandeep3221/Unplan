"use client";

import { useMemberProfile } from "@/hooks/member-queries";
import { MemberCommunities } from "@/components/features/member-communities";

export default function Page() {
  const { data: profile } = useMemberProfile();
  return profile ? <MemberCommunities profile={profile} /> : null;
}
