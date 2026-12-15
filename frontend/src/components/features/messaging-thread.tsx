"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Archive,
  ArrowBendUpLeft,
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowSquareOut,
  Bell,
  BellSlash,
  Check,
  Checks,
  DotsThreeVertical,
  Flag,
  ImageSquare,
  LockSimple,
  PaperPlaneRight,
  PencilSimple,
  Prohibit,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { ConversationAvatar } from "@/components/features/conversation-avatar";
import { ReportSheet } from "@/components/features/report-sheet";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { Button, buttonClasses } from "@/components/ui/button";
import { formatChatDayLabel, formatChatTime } from "@/lib/date-time";
import {
  notifyMessagesUpdated,
  subscribeRealtimeSignal,
  type SyncStatus,
} from "@/lib/realtime/client";
import { Z_INDEX } from "@/lib/z-index";
import {
  acceptDirectRequest,
  blockUser,
  declineDirectRequest,
  deleteMessage,
  editMessage,
  getConversationRealtime,
  listMessages,
  markConversationRead,
  MessagingApiError,
  sendMessage,
  updateConversationPreferences,
  uploadMessageAttachment,
} from "@/services/messaging";
import type { ConversationMeta, MessageItem } from "@/types/messaging";

type ThreadLoadState = "loading" | "error" | "revoked" | "success";

interface StagedUpload {
  localId: string;
  previewUrl: string;
  status: "uploading" | "ready" | "error";
  attachmentId?: string;
  error?: string;
}

interface FailedPayload {
  content: string | null;
  replyToMessageId: string | null;
  attachmentIds: string[];
  clientMutationId: string;
}

const EDIT_WINDOW_MS = 15 * 60 * 1000;

function mergeMessages(existing: MessageItem[], incoming: MessageItem[], replaceTail: boolean): MessageItem[] {
  if (replaceTail) {
    const failedOptimistic = existing.filter((m) => m.optimisticStatus === "failed");
    const merged = [...incoming];
    for (const opt of failedOptimistic) {
      if (!merged.some((m) => m.clientMutationId === opt.clientMutationId)) {
        merged.push(opt);
      }
    }
    return merged;
  }

  const byClientId = new Map<string, MessageItem>();
  for (const m of existing) {
    byClientId.set(m.clientMutationId, m);
  }
  for (const m of incoming) {
    byClientId.set(m.clientMutationId, m);
  }

  return [...byClientId.values()].sort((a, b) => {
    const seqA = a.optimisticStatus ? Number.MAX_SAFE_INTEGER : a.seq;
    const seqB = b.optimisticStatus ? Number.MAX_SAFE_INTEGER : b.seq;
    if (seqA !== seqB) return seqA - seqB;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

function dayKey(isoString: string): string {
  const d = new Date(isoString);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function MessagingThread({
  conversationId,
  currentUsername,
}: {
  conversationId: string;
  currentUsername: string | null;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();

  const [loadState, setLoadState] = useState<ThreadLoadState>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [conversation, setConversation] = useState<ConversationMeta | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("connecting");

  // Composer & interaction state
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState<MessageItem | null>(null);
  const [editingTarget, setEditingTarget] = useState<MessageItem | null>(null);
  const [stagedUploads, setStagedUploads] = useState<StagedUpload[]>([]);
  const [failedPayloads, setFailedPayloads] = useState<Record<string, FailedPayload>>({});
  const [composerError, setComposerError] = useState("");
  const [sendingEdit, setSendingEdit] = useState(false);

  // Header & modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MessageItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    targetType: "USER" | "MESSAGE";
    targetId: string;
    label: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const scrollRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stagedRef = useRef<StagedUpload[]>([]);
  const lastReadSentRef = useRef(0);
  const initialScrolledRef = useRef(false);

  useEffect(() => {
    stagedRef.current = stagedUploads;
  }, [stagedUploads]);

  useEffect(() => {
    return () => {
      for (const item of stagedRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  // Update clock once per minute so 15m edit window hides cleanly when expired
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!lightboxUrl) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxUrl(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxUrl]);

  const markReadIfNeeded = useCallback(
    async (conv: ConversationMeta, latestSeq: number) => {
      if (latestSeq <= 0) return;
      const knownRead = Math.max(conv.myLastReadSeq, lastReadSentRef.current);
      if (latestSeq <= knownRead) return;
      lastReadSentRef.current = latestSeq;
      try {
        await markConversationRead(conv.id, latestSeq);
        notifyMessagesUpdated();
      } catch {
        // Non-blocking read marker
      }
    },
    []
  );

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    initialScrolledRef.current = false;
    lastReadSentRef.current = 0;

    listMessages(conversationId, { limit: 30 })
      .then((res) => {
        if (!active) return;
        setConversation(res.conversation);
        setMessages(res.items);
        setHasMoreOlder(res.hasMoreOlder);
        setLoadState("success");
        if (document.visibilityState === "visible") {
          void markReadIfNeeded(res.conversation, res.latestSeq);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (
          err instanceof MessagingApiError &&
          (err.status === 401 || err.status === 403 || err.status === 404)
        ) {
          setErrorMsg(err.message);
          setLoadState("revoked");
        } else {
          setErrorMsg(err instanceof Error ? err.message : "Could not load this conversation.");
          setLoadState("error");
        }
      });

    return () => {
      active = false;
    };
  }, [conversationId, reloadTick, markReadIfNeeded]);

  // Scroll to bottom once initial messages render
  useEffect(() => {
    if (loadState === "success" && !initialScrolledRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      initialScrolledRef.current = true;
    }
  }, [loadState, messages.length]);

  const syncLatest = useCallback(async () => {
    const container = scrollRef.current;
    const nearBottom = container
      ? container.scrollHeight - container.scrollTop - container.clientHeight < 140
      : true;

    const res = await listMessages(conversationId, { limit: 30 });
    setConversation(res.conversation);

    setMessages((prev) => {
      const prevMaxSeq = prev.reduce((max, m) => (!m.optimisticStatus && m.seq > max ? m.seq : max), 0);
      const incomingMinSeq = res.items.length > 0 ? res.items[0].seq : 0;
      const hasGap = prevMaxSeq > 0 && incomingMinSeq > prevMaxSeq + 1;
      if (hasGap) {
        setHasMoreOlder(res.hasMoreOlder);
      }
      return mergeMessages(prev, res.items, hasGap);
    });

    if (document.visibilityState === "visible") {
      void markReadIfNeeded(res.conversation, res.latestSeq);
    }

    if (nearBottom) {
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  }, [conversationId, markReadIfNeeded]);

  useEffect(() => {
    if (loadState !== "success") return;

    const unsubscribe = subscribeRealtimeSignal({
      fetchDescriptor: () => getConversationRealtime(conversationId),
      onSignal: syncLatest,
      onStatusChange: setSyncStatus,
      onAccessRevoked: () => {
        setErrorMsg("You no longer have access to this conversation.");
        setLoadState("revoked");
        notifyMessagesUpdated();
      },
      fallbackIntervalMs: 5000,
    });

    return () => {
      unsubscribe();
    };
  }, [conversationId, loadState, syncLatest]);

  async function handleLoadOlder() {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    const oldestServerMsg = messages.find((m) => !m.optimisticStatus);
    if (!oldestServerMsg) return;

    const container = scrollRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;

    setLoadingOlder(true);
    try {
      const res = await listMessages(conversationId, {
        beforeSeq: oldestServerMsg.seq,
        limit: 30,
      });
      setHasMoreOlder(res.hasMoreOlder);
      setMessages((prev) => mergeMessages(prev, res.items, false));

      requestAnimationFrame(() => {
        if (container) {
          const delta = container.scrollHeight - prevScrollHeight;
          container.scrollTop += delta;
        }
      });
    } catch {
      // Keep current scroll position intact
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0 || !conversation?.canWrite) return;
    setComposerError("");

    const remainingSlots = Math.max(0, 4 - stagedUploads.length);
    const chosen = Array.from(files).slice(0, remainingSlots);
    if (chosen.length === 0) {
      setComposerError("At most 4 images can be attached to one message.");
      return;
    }

    for (const file of chosen) {
      const localId = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);
      setStagedUploads((prev) => [...prev, { localId, previewUrl, status: "uploading" }]);

      uploadMessageAttachment(conversationId, file)
        .then((res) => {
          setStagedUploads((prev) =>
            prev.map((u) =>
              u.localId === localId ? { ...u, status: "ready", attachmentId: res.id } : u
            )
          );
        })
        .catch((err) => {
          setStagedUploads((prev) =>
            prev.map((u) =>
              u.localId === localId
                ? {
                    ...u,
                    status: "error",
                    error: err instanceof Error ? err.message : "Upload failed",
                  }
                : u
            )
          );
        });
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function removeStagedUpload(localId: string) {
    setStagedUploads((prev) => {
      const target = prev.find((u) => u.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((u) => u.localId !== localId);
    });
  }

  async function dispatchMessage(payload: FailedPayload, localPreviews: string[]) {
    const optimisticId = `opt-${payload.clientMutationId}`;
    const optimisticMsg: MessageItem = {
      id: optimisticId,
      conversationId,
      seq: Number.MAX_SAFE_INTEGER,
      clientMutationId: payload.clientMutationId,
      type: payload.attachmentIds.length > 0 && !payload.content ? "IMAGE" : "TEXT",
      content: payload.content,
      sender: {
        username: currentUsername,
        displayName: "You",
        profileImageUrl: null,
      },
      isDeleted: false,
      attachments: [],
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            seq: replyTarget.seq,
            type: replyTarget.type,
            isDeleted: replyTarget.isDeleted,
            content: replyTarget.content,
            sender: {
              username: replyTarget.sender.username,
              displayName: replyTarget.sender.displayName,
            },
          }
        : null,
      createdAt: new Date().toISOString(),
      editedAt: null,
      deletedAt: null,
      optimisticStatus: "sending",
      localAttachmentPreviews: localPreviews,
    };

    setMessages((prev) => {
      const withoutPrevFailed = prev.filter((m) => m.clientMutationId !== payload.clientMutationId);
      return [...withoutPrevFailed, optimisticMsg];
    });

    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });

    try {
      const saved = await sendMessage(conversationId, payload);
      setFailedPayloads((prev) => {
        const next = { ...prev };
        delete next[payload.clientMutationId];
        return next;
      });
      setMessages((prev) => {
        const filtered = prev.filter(
          (m) => m.clientMutationId !== payload.clientMutationId && m.id !== saved.id
        );
        return mergeMessages(filtered, [saved], false);
      });
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              lastMessageSeq: Math.max(prev.lastMessageSeq, saved.seq),
              myLastReadSeq: Math.max(prev.myLastReadSeq, saved.seq),
            }
          : prev
      );
      lastReadSentRef.current = Math.max(lastReadSentRef.current, saved.seq);
      notifyMessagesUpdated();
    } catch (err) {
      if (err instanceof MessagingApiError && (err.status === 403 || err.status === 404)) {
        setMessages((prev) => prev.filter((m) => m.clientMutationId !== payload.clientMutationId));
        setErrorMsg(err.message);
        setLoadState("revoked");
        return;
      }
      setFailedPayloads((prev) => ({ ...prev, [payload.clientMutationId]: payload }));
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMutationId === payload.clientMutationId
            ? { ...m, optimisticStatus: "failed" }
            : m
        )
      );
      setComposerError(err instanceof Error ? err.message : "Failed to send message.");
    }
  }

  async function handleSubmitComposer(event?: React.FormEvent) {
    event?.preventDefault();
    if (!conversation) return;
    setComposerError("");

    if (editingTarget) {
      const trimmed = draft.trim();
      if (!trimmed) {
        setComposerError("Message cannot be empty.");
        return;
      }
      setSendingEdit(true);
      try {
        const updated = await editMessage(conversationId, editingTarget.id, trimmed);
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingTarget(null);
        setDraft("");
      } catch (err) {
        setComposerError(err instanceof Error ? err.message : "Could not edit message.");
      } finally {
        setSendingEdit(false);
      }
      return;
    }

    if (stagedUploads.some((u) => u.status === "uploading")) {
      setComposerError("Wait for image uploads to finish.");
      return;
    }
    if (stagedUploads.some((u) => u.status === "error")) {
      setComposerError("Remove failed image uploads before sending.");
      return;
    }

    const cleanContent = draft.trim() || null;
    const attachmentIds = stagedUploads
      .map((u) => u.attachmentId)
      .filter((id): id is string => Boolean(id));

    if (!cleanContent && attachmentIds.length === 0) return;

    const payload: FailedPayload = {
      content: cleanContent,
      replyToMessageId: replyTarget?.id ?? null,
      attachmentIds,
      clientMutationId: crypto.randomUUID(),
    };

    const previews = stagedUploads.map((u) => u.previewUrl);
    setDraft("");
    setReplyTarget(null);
    setStagedUploads([]);
    await dispatchMessage(payload, previews);
  }

  async function handleRetryFailed(msg: MessageItem) {
    const payload = failedPayloads[msg.clientMutationId];
    if (!payload) return;
    setComposerError("");
    await dispatchMessage(payload, msg.localAttachmentPreviews ?? []);
  }

  function handleDismissFailed(msg: MessageItem) {
    setFailedPayloads((prev) => {
      const next = { ...prev };
      delete next[msg.clientMutationId];
      return next;
    });
    setMessages((prev) => prev.filter((m) => m.clientMutationId !== msg.clientMutationId));
  }

  async function handleAcceptOrDecline(decision: "accept" | "decline") {
    if (!conversation || requestBusy) return;
    setRequestBusy(true);
    setComposerError("");
    try {
      if (decision === "accept") {
        const updated = await acceptDirectRequest(conversation.id);
        setConversation(updated);
        notifyMessagesUpdated();
      } else {
        await declineDirectRequest(conversation.id);
        notifyMessagesUpdated();
        router.push("/messages");
      }
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not update request.");
    } finally {
      setRequestBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const tombstoned = await deleteMessage(conversationId, deleteTarget.id);
      setMessages((prev) => prev.map((m) => (m.id === tombstoned.id ? tombstoned : m)));
      setDeleteTarget(null);
      notifyMessagesUpdated();
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not delete message.");
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleTogglePreference(pref: "muted" | "archived") {
    if (!conversation) return;
    setMenuOpen(false);
    try {
      const res = await updateConversationPreferences(
        conversation.id,
        pref === "muted" ? { muted: !conversation.muted } : { archived: !conversation.archived }
      );
      setConversation((prev) =>
        prev ? { ...prev, muted: res.muted, archived: res.archived } : prev
      );
      notifyMessagesUpdated();
      if (pref === "archived" && res.archived) {
        router.push("/messages");
      }
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not update conversation.");
    }
  }

  async function handleConfirmBlock() {
    if (!conversation?.otherUser || blockBusy) return;
    setBlockBusy(true);
    try {
      await blockUser(conversation.otherUser.id);
      setBlockConfirmOpen(false);
      notifyMessagesUpdated();
      router.push("/messages");
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not block user.");
      setBlockConfirmOpen(false);
    } finally {
      setBlockBusy(false);
    }
  }

  const allowSinglePendingIntro = useMemo(() => {
    if (!conversation) return false;
    return (
      conversation.type === "DIRECT" &&
      conversation.directRequestStatus === "PENDING" &&
      !conversation.isRequestRecipient &&
      conversation.lastMessageSeq === 0
    );
  }, [conversation]);

  const composerEnabled = Boolean(conversation?.canWrite || allowSinglePendingIntro);

  const latestOwnSeq = useMemo(() => {
    let maxSeq = 0;
    for (const m of messages) {
      if (!m.optimisticStatus && m.sender.username === currentUsername && m.seq > maxSeq) {
        maxSeq = m.seq;
      }
    }
    return maxSeq;
  }, [messages, currentUsername]);

  if (loadState === "loading") {
    return (
      <div className="flex h-full flex-col bg-[var(--canvas)] md:bg-[var(--surface)]" role="status" aria-label="Loading conversation">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
          <div className="h-10 w-10 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
          <div className="grid gap-1.5">
            <div className="h-4 w-36 animate-pulse rounded bg-[var(--surface-tint)]" />
            <div className="h-3 w-24 animate-pulse rounded bg-[var(--surface-subtle)]" />
          </div>
        </div>
        <div className="flex-1 space-y-4 p-4">
          <div className="h-12 w-56 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
          <div className="ml-auto h-12 w-48 animate-pulse rounded-2xl bg-[var(--surface-tint)]" />
          <div className="h-16 w-64 animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
        </div>
      </div>
    );
  }

  if (loadState === "revoked" || loadState === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center bg-[var(--canvas)] md:bg-[var(--surface)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
          {loadState === "revoked" ? (
            <LockSimple className="h-6 w-6 text-[var(--accent)]" weight="regular" aria-hidden="true" />
          ) : (
            <WarningCircle className="h-6 w-6 text-[var(--danger)]" weight="fill" aria-hidden="true" />
          )}
        </div>
        <h2 className="mt-4 text-lg font-bold text-[var(--ink)]">
          {loadState === "revoked" ? "Conversation unavailable" : "Could not open conversation"}
        </h2>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--ink-secondary)]">
          {errorMsg || "Access to this conversation may have changed."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Link href="/messages" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <ArrowLeft className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Back to messages</span>
          </Link>
          {loadState === "error" && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setLoadState("loading");
                setErrorMsg("");
                setReloadTick((n) => n + 1);
              }}
            >
              <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!conversation) return null;

  return (
    <div className="flex h-full flex-col bg-[var(--canvas)] md:bg-[var(--surface)]">
      {/* Thread Header */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/messages"
            aria-label="Back to messages"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--ink)] transition-colors hover:bg-[var(--surface-subtle)] md:hidden"
          >
            <ArrowLeft className="h-5 w-5" weight="regular" aria-hidden="true" />
          </Link>

          <ConversationAvatar
            type={conversation.type}
            title={conversation.title}
            avatarUrl={conversation.avatarUrl}
            isPrivateContext={conversation.isPrivateContext}
            sizeClass="h-10 w-10"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {conversation.contextHref ? (
                <Link
                  href={conversation.contextHref}
                  className="truncate text-sm font-bold text-[var(--ink)] hover:text-[var(--accent)] sm:text-base"
                >
                  {conversation.title}
                </Link>
              ) : (
                <h2 className="truncate text-sm font-bold text-[var(--ink)] sm:text-base">
                  {conversation.title}
                </h2>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
              <span className="truncate">{conversation.subtitle || "Chat"}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    syncStatus === "live"
                      ? "bg-[var(--success)]"
                      : syncStatus === "reconnecting" || syncStatus === "connecting"
                        ? "bg-[var(--accent)]"
                        : "bg-[var(--ink-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {syncStatus === "live"
                    ? "Live"
                    : syncStatus === "reconnecting"
                      ? "Syncing"
                      : "Polling"}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            aria-label="Conversation options"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <DotsThreeVertical className="h-5 w-5" weight="bold" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              style={{ zIndex: Z_INDEX.dropdown }}
              className="absolute right-0 mt-1.5 w-52 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-elevated)]"
            >
              {conversation.contextHref && (
                <Link
                  role="menuitem"
                  href={conversation.contextHref}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                >
                  <ArrowSquareOut className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>
                    {conversation.type === "DIRECT"
                      ? "View profile"
                      : conversation.type === "EXPERIENCE"
                        ? "View experience"
                        : "View club"}
                  </span>
                </Link>
              )}

              <button
                role="menuitem"
                type="button"
                onClick={() => void handleTogglePreference("muted")}
                className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                {conversation.muted ? (
                  <Bell className="h-4 w-4" weight="regular" aria-hidden="true" />
                ) : (
                  <BellSlash className="h-4 w-4" weight="regular" aria-hidden="true" />
                )}
                <span>{conversation.muted ? "Unmute chat" : "Mute chat"}</span>
              </button>

              <button
                role="menuitem"
                type="button"
                onClick={() => void handleTogglePreference("archived")}
                className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <Archive className="h-4 w-4" weight="regular" aria-hidden="true" />
                <span>{conversation.archived ? "Move to inbox" : "Archive chat"}</span>
              </button>

              {conversation.type === "DIRECT" && conversation.otherUser && (
                <>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportTarget({
                        targetType: "USER",
                        targetId: conversation.otherUser!.id,
                        label: conversation.otherUser!.username
                          ? `@${conversation.otherUser!.username}`
                          : "user",
                      });
                    }}
                    className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                  >
                    <Flag className="h-4 w-4" weight="regular" aria-hidden="true" />
                    <span>Report user</span>
                  </button>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setBlockConfirmOpen(true);
                    }}
                    className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    <Prohibit className="h-4 w-4" weight="regular" aria-hidden="true" />
                    <span>Block user</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Incoming Direct Message Request Banner */}
      {conversation.type === "DIRECT" &&
        conversation.directRequestStatus === "PENDING" &&
        conversation.isRequestRecipient && (
          <div className="shrink-0 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--ink)]">
                  Message request from {conversation.title}
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Accept to reply or share photos. Declining closes this request.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={requestBusy}
                  onClick={() => void handleAcceptOrDecline("decline")}
                >
                  Decline
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  busy={requestBusy}
                  onClick={() => void handleAcceptOrDecline("accept")}
                >
                  Accept
                </Button>
              </div>
            </div>
          </div>
        )}

      {/* Message Timeline */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-5"
      >
        {hasMoreOlder && (
          <div className="mb-4 flex justify-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              busy={loadingOlder}
              onClick={handleLoadOlder}
            >
              {loadingOlder ? "Loading older..." : "Load older messages"}
            </Button>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-semibold text-[var(--ink)]">Start the conversation</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--ink-muted)]">
              {conversation.type === "DIRECT"
                ? "Send a friendly note to break the ice."
                : "Messages here are visible to active members in this chat."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const showDayDivider =
                !prev || dayKey(prev.createdAt) !== dayKey(msg.createdAt);
              const isMine =
                Boolean(msg.optimisticStatus) ||
                (Boolean(currentUsername) && msg.sender.username === currentUsername);
              const senderName =
                msg.sender.displayName ||
                (msg.sender.username ? `@${msg.sender.username}` : "Member");

              const canEdit =
                isMine &&
                !msg.optimisticStatus &&
                !msg.isDeleted &&
                Boolean(msg.content) &&
                conversation.canWrite &&
                nowMs - new Date(msg.createdAt).getTime() <= EDIT_WINDOW_MS;

              const canDelete =
                isMine && !msg.optimisticStatus && !msg.isDeleted && conversation.canWrite;

              const isLatestMine = isMine && !msg.optimisticStatus && msg.seq === latestOwnSeq;
              const seenByOther =
                conversation.type === "DIRECT" &&
                (conversation.otherMemberLastReadSeq ?? 0) >= msg.seq;

              return (
                <div key={msg.clientMutationId}>
                  {showDayDivider && (
                    <div className="my-4 flex items-center justify-center">
                      <span className="rounded-full bg-[var(--surface-subtle)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                        {formatChatDayLabel(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  <div
                    id={`msg-${msg.id}`}
                    className={`group flex items-end gap-2 ${
                      isMine ? "justify-end" : "justify-start"
                    }`}
                  >
                    {!isMine && (
                      <div className="relative mb-5 h-7 w-7 shrink-0 overflow-hidden rounded-full bg-[var(--surface-tint)]">
                        {msg.sender.profileImageUrl ? (
                          <Image
                            unoptimized
                            referrerPolicy="no-referrer"
                            src={msg.sender.profileImageUrl}
                            alt={senderName}
                            fill
                            className="object-cover"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-[10px] font-bold text-[var(--ink-muted)]">
                            {senderName[0]?.toUpperCase() ?? "M"}
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${
                        isMine ? "items-end" : "items-start"
                      }`}
                    >
                      {!isMine && conversation.type !== "DIRECT" && (
                        <div className="mb-1 px-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                          {msg.sender.username ? (
                            <Link
                              href={`/users/${msg.sender.username}`}
                              className="hover:text-[var(--accent)]"
                            >
                              {senderName}
                            </Link>
                          ) : (
                            <span>{senderName}</span>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        {/* Desktop quick actions on left for own messages */}
                        {isMine && !msg.isDeleted && !msg.optimisticStatus && (
                          <div className="hidden items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:flex">
                            {composerEnabled && (
                              <button
                                type="button"
                                aria-label="Reply"
                                onClick={() => {
                                  setEditingTarget(null);
                                  setReplyTarget(msg);
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                              >
                                <ArrowBendUpLeft className="h-3.5 w-3.5" weight="regular" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                aria-label="Edit message"
                                onClick={() => {
                                  setReplyTarget(null);
                                  setEditingTarget(msg);
                                  setDraft(msg.content ?? "");
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                              >
                                <PencilSimple className="h-3.5 w-3.5" weight="regular" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                aria-label="Delete message"
                                onClick={() => setDeleteTarget(msg)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                              >
                                <Trash className="h-3.5 w-3.5" weight="regular" />
                              </button>
                            )}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                            msg.isDeleted
                              ? "border border-[var(--border)] bg-[var(--surface)] italic text-[var(--ink-muted)]"
                              : isMine
                                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                                : "bg-[var(--surface-subtle)] text-[var(--ink)]"
                          } ${msg.optimisticStatus === "sending" ? "opacity-75" : ""}`}
                        >
                          {/* Reply Quote */}
                          {!msg.isDeleted && msg.replyTo && (
                            <button
                              type="button"
                              onClick={() => {
                                document
                                  .getElementById(`msg-${msg.replyTo?.id}`)
                                  ?.scrollIntoView({ behavior: "smooth", block: "center" });
                              }}
                              className={`mb-2 block w-full rounded-xl border-l-2 px-2.5 py-1.5 text-left text-xs ${
                                isMine
                                  ? "border-white/70 bg-black/15 text-current"
                                  : "border-[var(--accent)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                              }`}
                            >
                              <p className="font-bold">
                                {msg.replyTo.sender.displayName ||
                                  (msg.replyTo.sender.username
                                    ? `@${msg.replyTo.sender.username}`
                                    : "Member")}
                              </p>
                              <p className="truncate opacity-85">
                                {msg.replyTo.isDeleted
                                  ? "Original message deleted"
                                  : msg.replyTo.type === "IMAGE" && !msg.replyTo.content
                                    ? "Photo"
                                    : msg.replyTo.content}
                              </p>
                            </button>
                          )}

                          {/* Attachments */}
                          {!msg.isDeleted && msg.attachments.length > 0 && (
                            <div
                              className={`mb-1.5 grid gap-1.5 ${
                                msg.attachments.length > 1 ? "grid-cols-2" : "grid-cols-1"
                              }`}
                            >
                              {msg.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => setLightboxUrl(att.url)}
                                  className="relative aspect-[4/3] w-48 max-w-full overflow-hidden rounded-xl bg-black/10 focus-visible:outline-2"
                                >
                                  <AuthorizedMediaImage
                                    apiPath={att.url}
                                    alt="Message attachment"
                                    fallback={
                                      <div className="flex h-full w-full items-center justify-center text-xs opacity-70">
                                        Loading photo...
                                      </div>
                                    }
                                  />
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Optimistic local previews */}
                          {msg.localAttachmentPreviews &&
                            msg.localAttachmentPreviews.length > 0 && (
                              <div className="mb-1.5 grid grid-cols-2 gap-1.5">
                                {msg.localAttachmentPreviews.map((src, i) => (
                                  <div
                                    key={i}
                                    className="relative aspect-[4/3] w-36 overflow-hidden rounded-xl bg-black/10"
                                  >
                                    <Image
                                      unoptimized
                                      src={src}
                                      alt="Uploading attachment"
                                      fill
                                      className="object-cover"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}

                          {msg.isModerated ? (
                            <span>Message removed by moderation</span>
                          ) : msg.isDeleted ? (
                            <span>Message deleted</span>
                          ) : (
                            msg.content && (
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            )
                          )}
                        </div>

                        {/* Desktop quick actions on right for incoming messages */}
                        {!isMine && !msg.isDeleted && !msg.optimisticStatus && (
                          <div className="hidden items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 sm:flex">
                            {composerEnabled && (
                              <button
                                type="button"
                                aria-label="Reply"
                                onClick={() => {
                                  setEditingTarget(null);
                                  setReplyTarget(msg);
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                              >
                                <ArrowBendUpLeft className="h-3.5 w-3.5" weight="regular" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label="Report message"
                              onClick={() =>
                                setReportTarget({
                                  targetType: "MESSAGE",
                                  targetId: msg.id,
                                  label: "message",
                                })
                              }
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                            >
                              <Flag className="h-3.5 w-3.5" weight="regular" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Metadata, Receipts & Mobile inline actions */}
                      <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-[var(--ink-muted)]">
                        {msg.optimisticStatus === "failed" ? (
                          <div className="flex items-center gap-2 text-[var(--danger)]">
                            <span className="font-semibold">Failed to send</span>
                            <button
                              type="button"
                              onClick={() => void handleRetryFailed(msg)}
                              className="font-bold underline"
                            >
                              Retry
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismissFailed(msg)}
                              className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <>
                            <span>
                              {msg.optimisticStatus === "sending"
                                ? "Sending..."
                                : formatChatTime(msg.createdAt)}
                            </span>
                            {msg.editedAt && !msg.isDeleted && <span>· edited</span>}
                            {isLatestMine && (
                              <span className="inline-flex items-center gap-0.5 font-medium">
                                {seenByOther ? (
                                  <>
                                    <Checks
                                      className="h-3.5 w-3.5 text-[var(--accent)]"
                                      weight="bold"
                                      aria-hidden="true"
                                    />
                                    <span className="text-[var(--accent)]">Seen</span>
                                  </>
                                ) : (
                                  <Check className="h-3.5 w-3.5" weight="bold" aria-label="Sent" />
                                )}
                              </span>
                            )}
                            {/* Mobile-accessible action row */}
                            {!msg.isDeleted && !msg.optimisticStatus && (
                              <span className="flex items-center gap-2 sm:hidden">
                                {composerEnabled && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTarget(null);
                                      setReplyTarget(msg);
                                    }}
                                    className="font-semibold hover:text-[var(--ink)]"
                                  >
                                    Reply
                                  </button>
                                )}
                                {!isMine && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReportTarget({
                                        targetType: "MESSAGE",
                                        targetId: msg.id,
                                        label: "message",
                                      })
                                    }
                                    className="font-semibold text-[var(--ink-muted)] hover:text-[var(--danger)]"
                                  >
                                    Report
                                  </button>
                                )}
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTarget(null);
                                      setEditingTarget(msg);
                                      setDraft(msg.content ?? "");
                                    }}
                                    className="font-semibold hover:text-[var(--ink)]"
                                  >
                                    Edit
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(msg)}
                                    className="font-semibold text-[var(--danger)]"
                                  >
                                    Delete
                                  </button>
                                )}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Composer or Read-Only Notice */}
      {composerEnabled ? (
        <form
          onSubmit={handleSubmitComposer}
          className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] sm:px-5"
        >
          {allowSinglePendingIntro && (
            <p className="mb-2 text-xs text-[var(--ink-muted)]">
              Send an introduction message (up to 500 characters) to start this request.
            </p>
          )}

          {replyTarget && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-[var(--ink)]">
                  Replying to{" "}
                  {replyTarget.sender.displayName ||
                    (replyTarget.sender.username ? `@${replyTarget.sender.username}` : "member")}
                </p>
                <p className="truncate text-[var(--ink-muted)]">
                  {replyTarget.type === "IMAGE" && !replyTarget.content
                    ? "Photo"
                    : replyTarget.content}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel reply"
                onClick={() => setReplyTarget(null)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tint)]"
              >
                <X className="h-3.5 w-3.5" weight="bold" />
              </button>
            </div>
          )}

          {editingTarget && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs">
              <p className="font-bold text-[var(--accent)]">Editing message</p>
              <button
                type="button"
                aria-label="Cancel edit"
                onClick={() => {
                  setEditingTarget(null);
                  setDraft("");
                }}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--accent)] hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" weight="bold" />
              </button>
            </div>
          )}

          {stagedUploads.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {stagedUploads.map((item) => (
                <div
                  key={item.localId}
                  className="relative h-16 w-16 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]"
                >
                  <Image
                    unoptimized
                    src={item.previewUrl}
                    alt="Staged photo"
                    fill
                    className={`object-cover ${item.status === "uploading" ? "opacity-55" : ""}`}
                  />
                  {item.status === "uploading" && (
                    <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-[10px] font-semibold text-white">
                      Uploading
                    </span>
                  )}
                  {item.status === "error" && (
                    <span className="absolute inset-x-0 bottom-0 bg-[var(--danger)] py-0.5 text-center text-[10px] font-semibold text-white">
                      Failed
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => removeStagedUpload(item.localId)}
                    className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white"
                  >
                    <X className="h-3 w-3" weight="bold" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {composerError && (
            <p role="alert" className="mb-2 text-xs font-medium text-[var(--danger)]">
              {composerError}
            </p>
          )}

          <div className="flex items-end gap-2">
            {conversation.canWrite && !editingTarget && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleFileSelect(e.target.files)}
                />
                <button
                  type="button"
                  aria-label="Attach photo"
                  disabled={stagedUploads.length >= 4}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--canvas)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:opacity-45"
                >
                  <ImageSquare className="h-5 w-5" weight="regular" aria-hidden="true" />
                </button>
              </>
            )}

            <textarea
              rows={1}
              maxLength={allowSinglePendingIntro ? 500 : 2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmitComposer();
                }
              }}
              placeholder={
                editingTarget
                  ? "Edit your message..."
                  : allowSinglePendingIntro
                    ? "Write a short intro..."
                    : "Write a message..."
              }
              aria-label="Message text"
              className="max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl border border-[var(--border)] bg-[var(--canvas)] px-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />

            <Button
              type="submit"
              variant="primary"
              size="md"
              busy={sendingEdit}
              disabled={
                sendingEdit ||
                stagedUploads.some((u) => u.status === "uploading") ||
                (!draft.trim() && stagedUploads.every((u) => u.status !== "ready"))
              }
              aria-label={editingTarget ? "Save message" : "Send message"}
              className="h-11 w-11 shrink-0 px-0"
            >
              <PaperPlaneRight className="h-5 w-5" weight="fill" aria-hidden="true" />
            </Button>
          </div>
        </form>
      ) : (
        <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center text-xs font-medium text-[var(--ink-secondary)]">
          {conversation.readOnlyReason || "This conversation is read-only."}
        </div>
      )}

      {/* Image Lightbox */}
      <AnimatePresence>
        {lightboxUrl && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Photo preview"
            style={{ zIndex: Z_INDEX.mobileDrawer }}
            className="fixed inset-0 flex items-center justify-center bg-black/85 p-4"
          >
            <button
              type="button"
              aria-label="Close preview"
              onClick={() => setLightboxUrl(null)}
              className="fixed right-4 top-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" weight="bold" />
            </button>
            <motion.div
              initial={{ opacity: 0, scale: reduce ? 1 : 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: reduce ? 1 : 0.96 }}
              className="relative h-[80dvh] w-full max-w-3xl"
            >
              <AuthorizedMediaImage
                apiPath={lightboxUrl}
                alt="Attachment preview"
                className="object-contain"
                fallback={
                  <div className="flex h-full w-full items-center justify-center text-sm text-white/80">
                    Loading image...
                  </div>
                }
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ zIndex: Z_INDEX.mobileDrawer }}
          className="fixed inset-0 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <div className="w-full max-w-sm rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:rounded-2xl">
            <h2 className="text-lg font-bold text-[var(--ink)]">Delete this message?</h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              This removes the message text and any attached photos for everyone in the chat.
            </p>
            <div className="mt-5 flex justify-end gap-2 pb-[env(safe-area-inset-bottom)] sm:pb-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                busy={deleteBusy}
                onClick={() => void handleConfirmDelete()}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Block User Confirmation */}
      {blockConfirmOpen && conversation.otherUser && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ zIndex: Z_INDEX.mobileDrawer }}
          className="fixed inset-0 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:rounded-2xl">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              Block @{conversation.otherUser.username ?? "member"}?
            </h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Blocking hides this direct conversation and prevents new direct message requests. You
              can unblock them anytime from your profile settings.
            </p>
            <div className="mt-5 flex justify-end gap-2 pb-[env(safe-area-inset-bottom)] sm:pb-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={blockBusy}
                onClick={() => setBlockConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                busy={blockBusy}
                onClick={() => void handleConfirmBlock()}
              >
                Block user
              </Button>
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <ReportSheet
          open
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.label}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
