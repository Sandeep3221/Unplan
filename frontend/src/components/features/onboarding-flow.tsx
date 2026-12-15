"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, CheckCircle, MapPin, WarningCircle } from "@phosphor-icons/react";
import { account } from "@/services/account";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { InterestIcon } from "@/lib/interests";
import type { Option, Profile } from "@/types/profile";

const stepTitles = [
  "What should people call you?",
  "Where are you based?",
  "What gets you outside?",
];

const stepSubtitles = [
  "Pick a display name and a unique handle for your Unplan profile.",
  "Choose your home town so local plans anchor around your area.",
  "Select between 1 and 12 interests so Unplan can tailor your experience.",
];

const stepLabels = ["Identity", "Location", "Interests"];

export function OnboardingFlow({
  profile,
  onSave,
}: {
  profile: Profile;
  onSave: (profile: Profile) => void;
}) {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(profile.displayName ?? "");
  const [username, setUsername] = useState(profile.username ?? "");
  const [locationId, setLocationId] = useState(profile.location?.id ?? "");
  const [interestIds, setInterestIds] = useState<string[]>(
    profile.interests.map((row) => row.interest.id)
  );
  const [choices, setChoices] = useState<{ locations: Option[]; interests: Option[] } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([account<Option[]>("/locations"), account<Option[]>("/interests")])
      .then(([locations, interests]) => {
        if (active) setChoices({ locations, interests });
      })
      .catch(() => {
        if (active) setMessage("Unable to load profile options.");
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  function toggleInterest(id: string, checked: boolean) {
    setMessage("");
    if (checked) {
      if (interestIds.length >= 12) {
        setMessage("You can choose up to 12 interests.");
        return;
      }
      setInterestIds([...interestIds, id]);
    } else {
      setInterestIds(interestIds.filter((item) => item !== id));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");

    try {
      if (step === 1) {
        const result = await account<{ available: boolean }>(
          "/username?username=" + encodeURIComponent(username)
        );
        if (!result.available) throw Error("That username is already taken.");
        setStep(2);
        return;
      }

      if (step === 2) {
        if (!locationId) throw Error("Choose your home town to continue.");
        setStep(3);
        return;
      }

      if (!interestIds.length) throw Error("Choose at least one interest.");
      const saved = await account<Profile>("/onboarding", {
        method: "PUT",
        body: JSON.stringify({
          displayName: name,
          username,
          locationId,
          interestIds,
        }),
      });
      onSave(saved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save your profile.");
    } finally {
      setBusy(false);
    }
  }

  const optionsReady = Boolean(choices?.locations.length && choices?.interests.length);

  return (
    <div className="mx-auto w-full max-w-2xl py-6 sm:py-10">
      {/* Progress indicator */}
      <div className="mb-8 grid gap-3">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-[var(--accent)]">Step {step} of 3</span>
          <span className="text-[var(--ink-muted)]">{stepLabels[step - 1]}</span>
        </div>
        <div className="grid grid-cols-3 gap-2" role="progressbar" aria-label="Onboarding progress" aria-valuenow={step} aria-valuemin={1} aria-valuemax={3}>
          {[1, 2, 3].map((index) => (
            <div
              key={index}
              className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-tint)]"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  index <= step ? "w-full bg-[var(--accent)]" : "w-0 bg-[var(--accent)]"
                }`}
              />
            </div>
          ))}
        </div>
      </div>

      <form
        onSubmit={submit}
        className="min-w-0 sm:rounded-2xl sm:border sm:border-[var(--border)] sm:bg-[var(--surface)] sm:p-6"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="grid gap-6"
          >
            <div className="grid gap-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                {stepTitles[step - 1]}
              </h1>
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-[15px]">
                {stepSubtitles[step - 1]}
              </p>
            </div>

            {step === 1 && (
              <div className="grid gap-5">
                <Field
                  label="Display name"
                  required
                  maxLength={80}
                  placeholder="Tenzing Sherpa"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Field
                  label="Username"
                  required
                  pattern="[a-z0-9_]{3,30}"
                  minLength={3}
                  maxLength={30}
                  placeholder="tenzing_walks"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())}
                  helperText="3-30 lowercase letters, numbers, or underscores."
                />
              </div>
            )}

            {step === 2 && (
              <fieldset className="grid gap-3">
                <legend className="sr-only">Choose your home town</legend>
                {!choices ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[1, 2, 3, 4].map((skeleton) => (
                      <div
                        key={skeleton}
                        className="h-16 animate-pulse rounded-xl bg-[var(--surface-subtle)]"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {choices.locations.map((item) => {
                      const selected = locationId === item.id;
                      return (
                        <label
                          key={item.id}
                          className={`flex min-h-[60px] cursor-pointer items-center focus-within:outline-2 focus-within:outline-[var(--accent)] justify-between gap-3 rounded-xl border px-4 py-3 transition-all duration-150 ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] ring-1 ring-[var(--accent)]"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="locationId"
                            value={item.id}
                            checked={selected}
                            required
                            onChange={() => {
                              setMessage("");
                              setLocationId(item.id);
                            }}
                            className="sr-only"
                          />
                          <span className="flex items-center gap-3">
                            <MapPin
                              className={`h-5 w-5 shrink-0 ${
                                selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                              }`}
                              weight={selected ? "fill" : "regular"}
                              aria-hidden="true"
                            />
                            <span className="text-[15px] font-semibold text-[var(--ink)]">
                              {item.name}
                            </span>
                          </span>
                          {selected && (
                            <CheckCircle
                              className="h-5 w-5 shrink-0 text-[var(--accent)]"
                              weight="fill"
                              aria-hidden="true"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>
            )}

            {step === 3 && (
              <fieldset className="grid gap-3">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
                  <legend>Choose your interests</legend>
                  <span>{interestIds.length} of 12 selected</span>
                </div>
                {!choices ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {[1, 2, 3, 4, 5, 6].map((skeleton) => (
                      <div
                        key={skeleton}
                        className="h-12 animate-pulse rounded-xl bg-[var(--surface-subtle)]"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {choices.interests.map((item) => {
                      const selected = interestIds.includes(item.id);
                      const atLimit = interestIds.length >= 12 && !selected;
                      return (
                        <label
                          key={item.id}
                          className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-all duration-150 ${
                            atLimit
                              ? "cursor-not-allowed border-[var(--border)] bg-[var(--surface-subtle)] opacity-50"
                              : selected
                              ? "cursor-pointer border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] ring-1 ring-[var(--accent)]"
                              : "cursor-pointer border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            disabled={atLimit}
                            onChange={(e) => toggleInterest(item.id, e.target.checked)}
                            className="sr-only"
                          />
                          <InterestIcon
                            name={item.name}
                            className={`h-4 w-4 ${
                              selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                            }`}
                          />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>
            )}
          </motion.div>
        </AnimatePresence>

        {!choices && !message && (
          <p role="status" className="mt-4 text-xs text-[var(--ink-muted)]">
            Loading locations and interests...
          </p>
        )}

        {choices && (!choices.locations.length || !choices.interests.length) && (
          <p className="mt-4 text-sm text-[var(--ink-secondary)]">
            Profile options are unavailable. Please check back later.
          </p>
        )}

        {message && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-3 text-sm font-medium text-[var(--danger)]"
          >
            <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        {!choices && message && (
          <div className="mt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setMessage("");
                setAttempt(attempt + 1);
              }}
            >
              Retry loading options
            </Button>
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setMessage("");
                setStep(step - 1);
              }}
            >
              <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span>Back</span>
            </Button>
          ) : (
            <span />
          )}

          <Button type="submit" variant="primary" busy={busy} disabled={!optionsReady}>
            <span>
              {busy ? "Please wait..." : step < 3 ? "Continue" : "Complete profile"}
            </span>
            {!busy && <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </div>
  );
}
