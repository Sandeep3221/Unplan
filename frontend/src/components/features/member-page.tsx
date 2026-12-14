"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/layout/brand";
import { authClient } from "@/lib/auth/client";
import { account } from "@/services/account";
import type { Profile } from "@/types/profile";
import { ProfileEditor } from "./profile-editor";

const sections = ["Discover", "Explore", "Host", "My Activities", "Profile"];
const paths = ["discover", "explore", "host", "my-activities", "profile"];

export function MemberPage({ section }: { section: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    let active = true;
    account<Profile>("/me").then(data => {
      if (!active) return;
      if (!data.onboardingComplete && section !== "onboarding") router.replace("/onboarding");
      else if (data.onboardingComplete && section === "onboarding") router.replace("/home/discover");
      else setProfile(data);
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Unable to load profile."); });
    return () => { active = false; };
  }, [section, router, reload]);

  async function logout() {
    setSigningOut(true);
    try {
      const result = await authClient.signOut();
      if (result.error) throw Error();
      location.replace("/");
    } catch { setError("Unable to sign out. Try again."); setSigningOut(false); }
  }
  function saved(value: Profile) {
    if (section === "onboarding") router.replace("/home/discover");
    else { setProfile(value); setEditing(false); }
  }
  const placeholders: Record<string, string> = {
    discover: "There are no published activities in your area yet. Come back to see what your neighbours are planning.",
    explore: "Browse activities by town and interest once local hosts begin publishing.",
    host: "Hosting will open in a later release. You can add your interests to your profile now.",
    "my-activities": "Your joined and hosted activities will appear here when participation opens.",
  };
  return <><header className="topbar wrap"><Brand />
    {section !== "onboarding" && <nav className="member-nav" aria-label="Application">{paths.map((path, index) =>
      <Link key={path} href={"/home/" + path} aria-current={section === path ? "page" : undefined}>{sections[index]}</Link>)}</nav>}
    <details className="menu"><summary>{profile?.displayName || "Account"}</summary><div>
      <Link href="/home/profile">My profile</Link><button type="button" onClick={logout} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
    </div></details></header>
    <main className="wrap member-main">
      {error && <div role="alert">{error} <button onClick={() => { setError(""); setReload(reload + 1); }}>Retry</button> <Link href="/auth/login">Sign in</Link></div>}
      {!profile && !error && <p role="status">Loading your profile…</p>}
      {profile && (section === "onboarding" || editing ? <ProfileEditor profile={profile} onSave={saved} /> :
        section === "profile" ? <article className="profile">
          {profile.profileImageUrl && <Image unoptimized referrerPolicy="no-referrer" width={88} height={88} src={profile.profileImageUrl} alt="" />}
          <p className="eyebrow">Your profile</p><h1>{profile.displayName}</h1><p>@{profile.username} · {profile.location?.name}</p>
          <p>{profile.bio || "Add a bio to introduce yourself."}</p><h2>Interests</h2>
          <p>{profile.interests.map(row => row.interest.name).join(" · ")}</p><p>Email · {profile.email}</p>
          <button className="button" onClick={() => setEditing(true)}>Edit profile</button></article> :
        <article className="empty-state"><p className="eyebrow">{profile.location?.name} · North Bengal</p>
          <h1>{sections[paths.indexOf(section)]}</h1><p>{placeholders[section]}</p><Link className="text-link" href="/home/profile">View your profile →</Link></article>)}
    </main></>;
}
