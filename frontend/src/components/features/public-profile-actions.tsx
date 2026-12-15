"use client";

import { Modal } from "@/components/ui/modal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChatCircleDots, Prohibit, ShieldWarning, X } from "@phosphor-icons/react";
import { ReportSheet } from "@/components/features/report-sheet";
import { Button, buttonClasses } from "@/components/ui/button";
import { getPublicUserProfile, tryGetBearerToken } from "@/services/experiences";
import { blockUser, createDirectConversation, unblockUser } from "@/services/messaging";

export function PublicProfileActions({ username }: { username: string }) {
  const router = useRouter();
  const reduce = useReducedMotion();

  const [resolved, setResolved] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [isSelf, setIsSelf] = useState(false);
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [hasBlockedMe, setHasBlockedMe] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);

  const [dmSheetOpen, setDmSheetOpen] = useState(false);
  const [introText, setIntroText] = useState("");
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    tryGetBearerToken()
      .then((token) => {
        if (!active) return null;
        if (!token) {
          setSignedIn(false);
          setResolved(true);
          return null;
        }
        setSignedIn(true);
        return getPublicUserProfile(username, true);
      })
      .then((profile) => {
        if (!active || !profile) return;
        setTargetId(profile.id ?? null);
        setIsSelf(Boolean(profile.isSelf));
        setIsBlockedByMe(Boolean(profile.isBlockedByMe));
        setHasBlockedMe(Boolean(profile.hasBlockedMe));
        setResolved(true);
      })
      .catch(() => {
        if (active) setResolved(true);
      });
    return () => {
      active = false;
    };
  }, [username]);

  if (!resolved) {
    return <div className="h-10 w-28 animate-pulse rounded-full bg-[var(--surface-subtle)]" />;
  }

  if (isSelf) {
    return null;
  }

  if (!signedIn) {
    return (
      <Link
        href={`/auth/login?next=${encodeURIComponent(`/users/${username}`)}`}
        className={buttonClasses({ variant: "primary", size: "sm" })}
      >
        <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
        <span>Message</span>
      </Link>
    );
  }

  async function handleStartDm(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const conv = await createDirectConversation({
        recipientUsername: username,
        initialMessage: introText.trim() || null,
        clientMutationId: crypto.randomUUID(),
      });
      setDmSheetOpen(false);
      router.push(`/messages/${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start conversation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleBlock() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const target = targetId ?? username;
      if (isBlockedByMe) {
        await unblockUser(target);
        setIsBlockedByMe(false);
      } else {
        await blockUser(target);
        setIsBlockedByMe(true);
        setBlockConfirmOpen(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update block status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {isBlockedByMe ? (
          <Button type="button" variant="secondary" size="sm" busy={busy} onClick={handleToggleBlock}>
            <ShieldWarning className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Unblock</span>
          </Button>
        ) : hasBlockedMe ? (
          <span className="text-xs font-medium text-[var(--ink-muted)]">
            Messaging unavailable
          </span>
        ) : (
          <>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setError("");
                setDmSheetOpen(true);
              }}
            >
              <ChatCircleDots className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span>Message</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setError("");
                setBlockConfirmOpen(true);
              }}
              className="text-[var(--ink-muted)] hover:text-[var(--danger)]"
            >
              <Prohibit className="h-4 w-4" weight="regular" aria-hidden="true" />
              <span>Block</span>
            </Button>
          </>
        )}
        {targetId && (
          <ReportSheet
            targetType="USER"
            targetId={targetId}
            targetLabel={`@${username}`}
          />
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      )}

      {/* Direct Message Request Sheet */}
      <AnimatePresence>
        {dmSheetOpen && (
          <Modal
            onDismiss={() => !busy && setDmSheetOpen(false)}
            aria-labelledby="dm-sheet-title"
            className="flex items-end justify-center sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.16 }}
              onClick={() => !busy && setDmSheetOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <motion.form
              onSubmit={handleStartDm}
              initial={reduce ? { opacity: 1 } : { y: 36, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 36, opacity: 0 }}
              className="relative max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:p-6"
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 id="dm-sheet-title" className="text-lg font-bold text-[var(--ink)]">
                    Message @{username}
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Send an introduction note. They can accept before you chat freely.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDmSheetOpen(false)}
                  aria-label="Close"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>

              <textarea
                rows={3}
                maxLength={500}
                value={introText}
                onChange={(e) => setIntroText(e.target.value)}
                placeholder="Say hello or mention the activity you both enjoy..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
              <p className="mt-1 text-right text-[11px] text-[var(--ink-muted)]">
                {introText.length}/500
              </p>

              {error && (
                <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">
                  {error}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={busy}
                  onClick={() => setDmSheetOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="md" busy={busy}>
                  {busy ? "Opening..." : "Send request"}
                </Button>
              </div>
            </motion.form>
          </Modal>
        )}
      </AnimatePresence>

      {/* Block Confirmation */}
      {blockConfirmOpen && (
        <Modal
          onDismiss={() => !busy && setBlockConfirmOpen(false)}
          aria-label="Block member"
          className="flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:rounded-2xl">
            <h2 className="text-lg font-bold text-[var(--ink)]">Block @{username}?</h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Blocking prevents new direct message requests and hides your direct conversation with
              this person. You can unblock them anytime from your settings.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2 pb-[env(safe-area-inset-bottom)] sm:pb-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setBlockConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                busy={busy}
                onClick={handleToggleBlock}
              >
                Block user
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
