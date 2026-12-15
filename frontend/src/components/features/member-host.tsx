"use client";

import { useMemberProfile } from "@/hooks/member-queries";
import { HostWizard } from "./host-wizard";

export function MemberHost({ editId, communityId }: { editId?: string; communityId?: string }) {
  const { data: profile } = useMemberProfile();
  return profile ? <HostWizard profile={profile} editId={editId} initialCommunityId={communityId} /> : null;
}
