"use client";

import { useQueryClient } from "@tanstack/react-query";
import { memberKey, useMemberIdentity, useMemberProfile } from "@/hooks/member-queries";
import { OnboardingFlow } from "@/components/features/onboarding-flow";

export default function Page() {
  const identity = useMemberIdentity();
  const client = useQueryClient();
  const { data: profile } = useMemberProfile();
  return profile ? <OnboardingFlow profile={profile} onSave={(updated) => {
    client.setQueryData(memberKey(identity, "profile"), updated);
  }} /> : null;
}
