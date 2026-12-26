"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { memberKey, useMemberIdentity, useMemberProfile } from "@/hooks/member-queries";
import { MemberProfile } from "@/components/features/member-profile";
import { signOutMember } from "@/components/features/member-session";

const ProfileEditor = dynamic(() => import("@/components/features/profile-editor").then((module) => module.ProfileEditor), {
  loading: () => <p role="status">Loading profile editor...</p>,
});

export default function Page() {
  const { data: profile } = useMemberProfile();
  const identity = useMemberIdentity();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setSigningOut(true);
    try {
      await signOutMember();
    } catch (error) {
      setError((error as Error).message);
      setSigningOut(false);
    }
  }

  if (!profile) return null;
  if (editing) return <ProfileEditor profile={profile} onCancel={() => setEditing(false)} onSave={(updated) => {
    client.setQueryData(memberKey(identity, "profile"), updated);
    setEditing(false);
  }} />;

  return <>
    {error && <p role="alert" className="mb-4 text-sm text-[var(--danger)]">{error}</p>}
    <MemberProfile profile={profile} onEdit={() => setEditing(true)} signingOut={signingOut} onLogout={logout} />
  </>;
}
