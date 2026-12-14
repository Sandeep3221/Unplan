"use client";

import { useEffect, useState, type FormEvent } from "react";
import { account } from "@/services/account";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Option, Profile } from "@/types/profile";

export function ProfileEditor({ profile, onSave }: { profile: Profile; onSave: (profile: Profile) => void }) {
  const onboarding = !profile.onboardingComplete;
  const [step, setStep] = useState(1);
  const [name, setName] = useState(profile.displayName ?? "");
  const [username, setUsername] = useState(profile.username ?? "");
  const [locationId, setLocationId] = useState(profile.location?.id ?? "");
  const [interestIds, setInterestIds] = useState(profile.interests.map(row => row.interest.id));
  const [bio, setBio] = useState(profile.bio ?? "");
  const [image, setImage] = useState(profile.profileImageUrl ?? "");
  const [choices, setChoices] = useState<{locations: Option[]; interests: Option[]} | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([account<Option[]>("/locations"), account<Option[]>("/interests")])
      .then(([locations, interests]) => { if (active) setChoices({ locations, interests }); })
      .catch(() => { if (active) setMessage("Unable to load profile options."); });
    return () => { active = false; };
  }, [attempt]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (step === 1 || !onboarding) {
        const result = await account<{available: boolean}>("/username?username=" + encodeURIComponent(username));
        if (!result.available) throw Error("That username is already taken.");
      }
      if (onboarding && step < 3) { setStep(step + 1); return; }
      if (!interestIds.length) throw Error("Choose at least one interest.");
      const saved = await account<Profile>(onboarding ? "/onboarding" : "/me", {
        method: onboarding ? "PUT" : "PATCH",
        body: JSON.stringify({ displayName: name, username, locationId, interestIds,
          ...(!onboarding && { bio: bio || null, profileImageUrl: image || null }) }),
      });
      onSave(saved);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save your profile."); }
    finally { setBusy(false); }
  }
  const titles = ["What should we call you?", "Where are you based?", "What gets you outside?"];
  return <form onSubmit={submit} className="form-panel stack">
    {onboarding && <p className="eyebrow">Your profile · Step {step} of 3</p>}
    <h1>{onboarding ? titles[step - 1] : "Edit your profile"}</h1>
    {(!onboarding || step === 1) && <>
      <Field label="Display name" required maxLength={80} value={name} onChange={e => setName(e.target.value)} />
      <Field label="Username" required pattern="[a-z0-9_]{3,30}" minLength={3} maxLength={30} value={username}
        onChange={e => setUsername(e.target.value.toLowerCase())} aria-describedby="username-help" />
      <small id="username-help">3–30 lowercase letters, numbers or underscores.</small></>}
    {(!onboarding || step === 2) && <label className="field">Location<select required value={locationId} onChange={e => setLocationId(e.target.value)}>
      <option value="">Choose your town</option>{choices?.locations.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
    {(!onboarding || step === 3) && <fieldset><legend>Choose your interests</legend><div className="choices">
      {choices?.interests.map(item => <label key={item.id}><input type="checkbox" checked={interestIds.includes(item.id)}
        onChange={e => setInterestIds(e.target.checked ? [...interestIds, item.id] : interestIds.filter(id => id !== item.id))} />{item.name}</label>)}
    </div></fieldset>}
    {!onboarding && <><label className="field">Bio<textarea maxLength={300} value={bio} onChange={e => setBio(e.target.value)} /></label>
      <Field label="Profile photo URL (HTTPS)" type="url" value={image} onChange={e => setImage(e.target.value)} /></>}
    {!choices && !message && <p role="status">Loading locations and interests…</p>}
    {choices && (!choices.locations.length || !choices.interests.length) && <p>Profile options are unavailable. Please check back later.</p>}
    <p role="status">{message}</p>
    {!choices && message && <button type="button" onClick={() => { setMessage(""); setAttempt(attempt + 1); }}>Retry loading options</button>}
    <div className="actions">{onboarding && step > 1 && <button className="button secondary" type="button" disabled={busy} onClick={() => { setMessage(""); setStep(step - 1); }}>Back</button>}
      <Button busy={busy} disabled={!choices?.locations.length || !choices.interests.length}>{busy ? "Please wait…" : onboarding && step < 3 ? "Continue" : "Save profile"}</Button></div>
  </form>;
}
