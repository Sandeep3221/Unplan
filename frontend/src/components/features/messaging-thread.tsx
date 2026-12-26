"use client";

import { Modal } from "@/components/ui/modal";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memberKey, memberListQuery, useMemberIdentity } from "@/hooks/member-queries";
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
  DotsThree,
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
import { resolveApiMediaUrl } from "@/lib/api";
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
const MESSAGE_PAGE_SIZE = 30;

function mergeMessages(existing: MessageItem[], incoming: MessageItem[], replaceTail: boolean): MessageItem[] {
  if (replaceTail) {
    const optimistic = existing.filter((m) => m.optimisticStatus);
    const merged = [...incoming];
    for (const opt of optimistic) {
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
  const changed = new Map(incoming.map((message) => [message.id, message]));

  const reconciled = [...byClientId.values()].map((message) => {
    if (!message.replyTo) return message;
    const parent = changed.get(message.replyTo.id);
    return parent ? { ...message, replyTo: { ...message.replyTo, content: parent.content, isDeleted: parent.isDeleted } } : message;
  });
  return reconciled.sort((a, b) => {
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

interface ThreadCacheEntry {
  conversation: ConversationMeta;
  items: MessageItem[];
  hasMoreOlder: boolean;
  latestSeq: number;
}

function isRevokedStatusError(err: unknown): err is MessagingApiError {
  return err instanceof MessagingApiError && (err.status === 401 || err.status === 403 || err.status === 404);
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
  const client = useQueryClient();
  const identity = useMemberIdentity();
  const threadKey = useMemo(() => memberKey(identity, "thread", conversationId), [conversationId, identity]);

  const [revokedMsg, setRevokedMsg] = useState<string | null>(null);
  const [optimisticMessages, setOptimisticMessages] = useState<MessageItem[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("connecting");

  // Composer & interaction state
  const [actionMessageId, setActionMessageId] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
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
  const syncCursor = useRef<{ afterSeq: number; changedSince: string } | null>(null);
  const historyController = useRef<AbortController | null>(null);
  const supportsDelta = useRef(true);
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

  const threadQuery = useQuery<ThreadCacheEntry>({
    ...memberListQuery,
    queryKey: threadKey,
    queryFn: async ({ signal }) => {
      const existing = client.getQueryData<ThreadCacheEntry>(threadKey);
      if (existing && supportsDelta.current) {
        let delta = await listMessages(
          conversationId,
          {
            afterSeq: existing.latestSeq,
            changedSince: existing.conversation.updatedAt,
            limit: MESSAGE_PAGE_SIZE,
          },
          signal
        );
        const overflow = delta.hasMoreChanges === true;
        if (delta.hasMoreChanges === undefined) {
          supportsDelta.current = false;
        } else if (!overflow) {
          return {
            conversation: delta.conversation,
            items: delta.items.length ? mergeMessages(existing.items, delta.items, false) : existing.items,
            hasMoreOlder: existing.hasMoreOlder,
            latestSeq: delta.latestSeq,
          };
        }
        if (overflow || !supportsDelta.current) {
          delta = await listMessages(conversationId, { limit: MESSAGE_PAGE_SIZE }, signal);
          return {
            conversation: delta.conversation,
            items: delta.items,
            hasMoreOlder: delta.hasMoreOlder,
            latestSeq: delta.latestSeq,
          };
        }
      }
      const res = await listMessages(conversationId, { limit: MESSAGE_PAGE_SIZE }, signal);
      return {
        conversation: res.conversation,
        items: res.items,
        hasMoreOlder: res.hasMoreOlder,
        latestSeq: res.latestSeq,
      };
    },
  });

  const isRevoked = Boolean(revokedMsg) || isRevokedStatusError(threadQuery.error);
  const loadState: ThreadLoadState = isRevoked
    ? "revoked"
    : threadQuery.isPending || (threadQuery.isFetching && !threadQuery.data)
      ? "loading"
      : threadQuery.isError
        ? "error"
        : "success";
  const errorMsg = revokedMsg ?? (threadQuery.error instanceof Error ? threadQuery.error.message : "");
  const conversation = isRevoked ? null : threadQuery.data?.conversation ?? null;
  const hasMoreOlder = threadQuery.data?.hasMoreOlder ?? false;
  const messages = useMemo(
    () => (isRevoked ? [] : mergeMessages(threadQuery.data?.items ?? [], optimisticMessages, false)),
    [isRevoked, optimisticMessages, threadQuery.data?.items]
  );

  useEffect(() => {
    if (isRevokedStatusError(threadQuery.error)) {
      client.removeQueries({ queryKey: threadKey, exact: true });
    }
  }, [client, threadKey, threadQuery.error]);

  useEffect(() => {
    initialScrolledRef.current = false;
    lastReadSentRef.current = 0;
  }, [conversationId]);

  useEffect(() => {
    const data = threadQuery.data;
    if (!data || isRevoked) return;
    syncCursor.current = { afterSeq: data.latestSeq, changedSince: data.conversation.updatedAt };
    if (document.visibilityState === "visible") {
      void markReadIfNeeded(data.conversation, data.latestSeq);
    }
  }, [isRevoked, markReadIfNeeded, threadQuery.data]);

  // Scroll to bottom once initial messages render
  useEffect(() => {
    if (loadState === "success" && !initialScrolledRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      initialScrolledRef.current = true;
    }
  }, [loadState, messages.length]);

  const syncLatest = useCallback(async (signal: AbortSignal) => {
    const container = scrollRef.current;
    const nearBottom = container
      ? container.scrollHeight - container.scrollTop - container.clientHeight < 140
      : true;

    const cursor = syncCursor.current;
    if (!cursor) return;
    const tail = { limit: MESSAGE_PAGE_SIZE };
    let res = await listMessages(conversationId, supportsDelta.current ? { ...cursor, ...tail } : tail, signal);
    const deltaOverflow = res.hasMoreChanges === true;
    if (supportsDelta.current && res.hasMoreChanges === undefined) {
      supportsDelta.current = false;
      res = await listMessages(conversationId, tail, signal);
    } else if (deltaOverflow) {
      res = await listMessages(conversationId, tail, signal);
    }
    if (signal.aborted) return;
    const firstSeq = res.items[0]?.seq ?? 0;
    const replaceTail = deltaOverflow || (!supportsDelta.current && cursor.afterSeq > 0 && firstSeq > cursor.afterSeq + 1);
    syncCursor.current = { afterSeq: res.latestSeq, changedSince: res.conversation.updatedAt };
    client.setQueryData<ThreadCacheEntry>(threadKey, (prev) => ({
      conversation: res.conversation,
      items: replaceTail || res.items.length
        ? mergeMessages(prev?.items ?? [], res.items, replaceTail)
        : prev?.items ?? [],
      hasMoreOlder: replaceTail ? res.hasMoreOlder : (prev?.hasMoreOlder ?? res.hasMoreOlder),
      latestSeq: res.latestSeq,
    }));
    if (replaceTail || res.items.some((item) => item.isDeleted)) {
      setLightboxUrl((url) => replaceTail || res.items.some((item) => item.isDeleted && url?.includes(`/messages/${item.id}/attachments/`)) ? null : url);
    }

    if (document.visibilityState === "visible") {
      void markReadIfNeeded(res.conversation, res.latestSeq);
    }

    if (nearBottom && (replaceTail || res.items.some((item) => item.seq > cursor.afterSeq))) {
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  }, [client, conversationId, markReadIfNeeded, threadKey]);

  useEffect(() => {
    if (loadState !== "success") return;
    const controller = new AbortController();

    const unsubscribe = subscribeRealtimeSignal({
      fetchDescriptor: () => getConversationRealtime(conversationId),
      onSignal: () => syncLatest(controller.signal),
      onStatusChange: setSyncStatus,
      onAccessRevoked: () => {
        controller.abort();
        historyController.current?.abort();
        client.removeQueries({ queryKey: threadKey, exact: true });
        setOptimisticMessages([]);
        setLightboxUrl(null);
        setRevokedMsg("You no longer have access to this conversation.");
        notifyMessagesUpdated();
      },
      fallbackIntervalMs: 5000,
    });

    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [client, conversationId, loadState, syncLatest, threadKey]);

  async function handleLoadOlder() {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    const oldestServerMsg = messages.find((m) => !m.optimisticStatus);
    if (!oldestServerMsg) return;

    const container = scrollRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;

    setLoadingOlder(true);
    historyController.current?.abort();
    const controller = new AbortController();
    historyController.current = controller;
    try {
      const res = await listMessages(conversationId, {
        beforeSeq: oldestServerMsg.seq,
        limit: MESSAGE_PAGE_SIZE,
      }, controller.signal);
      if (controller.signal.aborted) return;
      client.setQueryData<ThreadCacheEntry>(threadKey, (prev) => prev && {
        ...prev,
        hasMoreOlder: res.hasMoreOlder,
        items: mergeMessages(prev.items, res.items, false),
      });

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

    setOptimisticMessages((prev) => {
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
      setOptimisticMessages((prev) =>
        prev.filter((m) => m.clientMutationId !== payload.clientMutationId && m.id !== saved.id)
      );
      client.setQueryData<ThreadCacheEntry>(threadKey, (prev) =>
        prev
          ? {
              ...prev,
              items: mergeMessages(prev.items, [saved], false),
              latestSeq: Math.max(prev.latestSeq, saved.seq),
              conversation: {
                ...prev.conversation,
                lastMessageSeq: Math.max(prev.conversation.lastMessageSeq, saved.seq),
                myLastReadSeq: Math.max(prev.conversation.myLastReadSeq, saved.seq),
              },
            }
          : prev
      );
      lastReadSentRef.current = Math.max(lastReadSentRef.current, saved.seq);
      notifyMessagesUpdated();
    } catch (err) {
      if (err instanceof MessagingApiError && (err.status === 403 || err.status === 404)) {
        setOptimisticMessages((prev) => prev.filter((m) => m.clientMutationId !== payload.clientMutationId));
        client.removeQueries({ queryKey: threadKey, exact: true });
        setRevokedMsg(err.message);
        return;
      }
      setFailedPayloads((prev) => ({ ...prev, [payload.clientMutationId]: payload }));
      setOptimisticMessages((prev) =>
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
        client.setQueryData<ThreadCacheEntry>(threadKey, (prev) =>
          prev ? { ...prev, items: prev.items.map((m) => (m.id === updated.id ? updated : m)) } : prev
        );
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
    setOptimisticMessages((prev) => prev.filter((m) => m.clientMutationId !== msg.clientMutationId));
  }

  async function handleAcceptOrDecline(decision: "accept" | "decline") {
    if (!conversation || requestBusy) return;
    setRequestBusy(true);
    setComposerError("");
    try {
      if (decision === "accept") {
        const updated = await acceptDirectRequest(conversation.id);
        client.setQueryData<ThreadCacheEntry>(threadKey, (prev) =>
          prev ? { ...prev, conversation: updated } : prev
        );
        notifyMessagesUpdated();
      } else {
        await declineDirectRequest(conversation.id);
        client.removeQueries({ queryKey: threadKey, exact: true });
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
      client.setQueryData<ThreadCacheEntry>(threadKey, (prev) =>
        prev ? { ...prev, items: prev.items.map((m) => (m.id === tombstoned.id ? tombstoned : m)) } : prev
      );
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
      client.setQueryData<ThreadCacheEntry>(threadKey, (prev) =>
        prev ? { ...prev, conversation: { ...prev.conversation, muted: res.muted, archived: res.archived } } : prev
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
      <div className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--canvas)] md:bg-[var(--surface)]" role="status" aria-label="Loading conversation">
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
                setRevokedMsg(null);
                void threadQuery.refetch();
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

  const actionMessage = messages.find((message) => message.id === actionMessageId && !message.isDeleted);
  const isOwnAction = Boolean(currentUsername) && actionMessage?.sender.username === currentUsername;
  const canEditAction = isOwnAction && conversation.canWrite && Boolean(actionMessage?.content) &&
    actionMessage !== undefined && nowMs - new Date(actionMessage.createdAt).getTime() <= EDIT_WINDOW_MS;
  const actionClass = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold hover:bg-[var(--surface-subtle)]";

  return (
    <div className="flex h-full flex-col bg-[var(--canvas)] md:bg-[var(--surface)]">
      {/* Thread Header */}
      <header className="flex shrink-0 items-center justify-between gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 md:gap-3 md:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
          <Link
            href="/messages"
            aria-label="Back to messages"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--ink)] transition-colors hover:bg-[var(--surface-subtle)] md:hidden"
          >
            <ArrowLeft className="h-5 w-5" weight="regular" aria-hidden="true" />
          </Link>

          <ConversationAvatar
            type={conversation.type}
            title={conversation.title}
            avatarUrl={conversation.avatarUrl}
            isPrivateContext={conversation.isPrivateContext}
            sizeClass="size-8 sm:size-9"
          />

          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              {conversation.contextHref ? (
                <Link
                  href={conversation.contextHref}
                  className="line-clamp-2 min-w-0 text-sm leading-tight font-bold [overflow-wrap:anywhere] hover:text-[var(--accent)]"
                >
                  {conversation.title}
                </Link>
              ) : (
                <h2 className="line-clamp-2 min-w-0 text-sm leading-tight font-bold [overflow-wrap:anywhere]">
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
                      : syncStatus === "connecting" ? "Connecting" : "Auto-refresh"}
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
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex size-11 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <DotsThreeVertical className="h-5 w-5" weight="bold" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              style={{ zIndex: Z_INDEX.dropdown }}
              className="absolute right-0 mt-1.5 max-h-[55dvh] w-52 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-elevated)]"
            >
              {conversation.contextHref && (
                <Link
                  href={conversation.contextHref}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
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
                type="button"
                onClick={() => void handleTogglePreference("muted")}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                {conversation.muted ? (
                  <Bell className="h-4 w-4" weight="regular" aria-hidden="true" />
                ) : (
                  <BellSlash className="h-4 w-4" weight="regular" aria-hidden="true" />
                )}
                <span>{conversation.muted ? "Unmute chat" : "Mute chat"}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleTogglePreference("archived")}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <Archive className="h-4 w-4" weight="regular" aria-hidden="true" />
                <span>{conversation.archived ? "Move to inbox" : "Archive chat"}</span>
              </button>

              {conversation.type === "DIRECT" && conversation.otherUser && (
                <>
                  <button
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
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                  >
                    <Flag className="h-4 w-4" weight="regular" aria-hidden="true" />
                    <span>Report user</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setBlockConfirmOpen(true);
                    }}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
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
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5"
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
          <div className="flex h-full flex-col items-center justify-center py-4 text-center">
            <p className="text-sm font-semibold text-[var(--ink)]">Start the conversation</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--ink-muted)]">
              {conversation.type === "DIRECT"
                ? "Send a friendly note to break the ice."
                : "Messages here are visible to active members in this chat."}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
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

              const isLatestMine = isMine && !msg.optimisticStatus && msg.seq === latestOwnSeq;
              const seenByOther =
                conversation.type === "DIRECT" &&
                (conversation.otherMemberLastReadSeq ?? 0) >= msg.seq;

              return (
                <div key={msg.clientMutationId}>
                  {showDayDivider && (
                    <div className="my-3 flex items-center justify-center">
                      <span className="text-xs font-semibold text-[var(--ink-secondary)]">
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
                      <div className="relative mb-5 size-6 shrink-0 overflow-hidden rounded-full bg-[var(--surface-tint)]">
                        {msg.sender.profileImageUrl ? (
                          <Image
                            unoptimized
                            referrerPolicy="no-referrer"
                            src={resolveApiMediaUrl(msg.sender.profileImageUrl)!}
                            alt=""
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
                      className={`flex min-w-0 max-w-[calc(100%-2rem)] flex-col sm:max-w-[84%] ${
                        isMine ? "items-end" : "items-start"
                      }`}
                    >
                      {!isMine && conversation.type !== "DIRECT" && (
                        <div className="mb-0.5 max-w-full px-1 text-xs font-semibold text-[var(--ink-muted)] [overflow-wrap:anywhere]">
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

                      <div className="flex min-w-0 max-w-full items-center gap-1">
                        <div
                          className={`min-w-0 max-w-full rounded-2xl px-3 py-2 text-sm leading-relaxed ${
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
                              className={`mb-2 block w-full rounded-xl px-2.5 py-1.5 text-left text-xs ${
                                isMine
                                  ? "bg-[var(--canvas)] text-[var(--ink-secondary)]"
                                  : "bg-[var(--surface)] text-[var(--ink-secondary)]"
                              }`}
                            >
                              <p className="font-semibold [overflow-wrap:anywhere]">
                                {msg.replyTo.sender.displayName ||
                                  (msg.replyTo.sender.username
                                    ? `@${msg.replyTo.sender.username}`
                                    : "Member")}
                              </p>
                              <p className="line-clamp-2 [overflow-wrap:anywhere]">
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
                              className={`mb-1.5 grid w-48 max-w-full gap-1.5 ${
                                msg.attachments.length > 1 ? "grid-cols-2" : "grid-cols-1"
                              }`}
                            >
                              {msg.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => setLightboxUrl(att.url)}
                                  aria-label="Open photo preview"
                                  style={{ aspectRatio: att.width && att.height ? `${att.width} / ${att.height}` : undefined }}
                                  className="relative aspect-[4/3] max-h-64 w-full min-w-0 overflow-hidden rounded-lg bg-black/10"
                                >
                                  <AuthorizedMediaImage
                                    apiPath={att.url}
                                    alt="Message attachment"
                                    loading={<div aria-hidden="true" className="h-full animate-pulse bg-black/10" />}
                                    fallback={<span className="grid h-full place-items-center p-2 text-xs">Photo unavailable</span>}
                                  />
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Optimistic local previews */}
                          {msg.localAttachmentPreviews &&
                            msg.localAttachmentPreviews.length > 0 && (
                              <div className="mb-1.5 grid w-48 max-w-full grid-cols-2 gap-1.5">
                                {msg.localAttachmentPreviews.map((src, i) => (
                                  <div
                                    key={i}
                                    className="relative aspect-[4/3] w-full min-w-0 overflow-hidden rounded-lg bg-black/10"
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
                              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{msg.content}</p>
                            )
                          )}
                        </div>

                        {!msg.isDeleted && !msg.optimisticStatus && (!isMine || composerEnabled || conversation.canWrite) && (
                          <button type="button" aria-label="Message actions" aria-haspopup="dialog"
                            onClick={() => setActionMessageId(msg.id)}
                            className={`flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] ${isMine ? "order-first" : ""}`}>
                            <DotsThree className="size-5" weight="bold" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Timestamps, receipts and retry actions */}
                      <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-[var(--ink-muted)]">
                        {msg.optimisticStatus === "failed" ? (
                          <div className="flex flex-wrap items-center gap-2 text-[var(--danger)]">
                            <span className="font-semibold">Failed to send</span>
                            <button
                              type="button"
                              onClick={() => void handleRetryFailed(msg)}
                              className="min-h-11 font-bold underline"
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
          className="max-h-[45dvh] shrink-0 overflow-y-auto overscroll-contain border-t border-[var(--border)] bg-[var(--surface)] px-4 pt-2 pb-[calc(0.5rem+var(--safe-area-bottom))] md:max-h-none"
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
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tint)]"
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
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--accent)] hover:bg-black/5"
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
                  className="relative size-16 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]"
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
                    className="absolute right-0 top-0 flex size-11 items-start justify-end rounded-lg p-1 text-white [&>svg]:rounded-full [&>svg]:bg-black/70"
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
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--canvas)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:opacity-45"
                >
                  <ImageSquare className="h-5 w-5" weight="regular" aria-hidden="true" />
                </button>
              </>
            )}

            <textarea
              ref={composerRef}
              rows={1}
              maxLength={allowSinglePendingIntro ? 500 : 2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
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
              className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-[var(--border-control)] bg-[var(--canvas)] px-3 py-2 text-base md:text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-offset-0"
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

      {actionMessage && (
        <Modal onDismiss={() => setActionMessageId(null)} aria-labelledby="message-actions-title"
          className="flex items-end justify-center bg-black/45 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-2xl bg-[var(--surface)] px-4 pt-2 pb-[calc(1rem+var(--safe-area-bottom))] sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 id="message-actions-title" className="font-bold">Message actions</h2>
              <button type="button" aria-label="Close message actions" onClick={() => setActionMessageId(null)}
                className="grid size-11 place-items-center rounded-lg hover:bg-[var(--surface-subtle)]">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            {composerEnabled && (
              <button type="button" className={actionClass} onClick={() => {
                setActionMessageId(null);
                setEditingTarget(null);
                setReplyTarget(actionMessage);
                requestAnimationFrame(() => composerRef.current?.focus());
              }}>
                <ArrowBendUpLeft className="size-4" aria-hidden="true" /> Reply
              </button>
            )}
            {canEditAction && (
              <button type="button" className={actionClass} onClick={() => {
                setActionMessageId(null);
                setReplyTarget(null);
                setEditingTarget(actionMessage);
                setDraft(actionMessage.content ?? "");
                requestAnimationFrame(() => composerRef.current?.focus());
              }}>
                <PencilSimple className="size-4" aria-hidden="true" /> Edit message
              </button>
            )}
            {isOwnAction && conversation.canWrite && (
              <button type="button" className={`${actionClass} text-[var(--danger)]`} onClick={() => {
                setActionMessageId(null);
                setDeleteTarget(actionMessage);
              }}>
                <Trash className="size-4" aria-hidden="true" /> Delete message
              </button>
            )}
            {!isOwnAction && (
              <button type="button" className={actionClass} onClick={() => {
                setActionMessageId(null);
                setReportTarget({ targetType: "MESSAGE", targetId: actionMessage.id, label: "message" });
              }}>
                <Flag className="size-4" aria-hidden="true" /> Report message
              </button>
            )}
          </div>
        </Modal>
      )}

      {/* Image Lightbox */}
      <AnimatePresence>
        {lightboxUrl && (
          <Modal
            onDismiss={() => setLightboxUrl(null)}
            aria-label="Photo preview"
            className="flex items-center justify-center bg-black/85 p-4"
          >
            <button
              type="button"
              aria-label="Close preview"
              onClick={() => setLightboxUrl(null)}
              className="fixed right-4 top-[calc(var(--safe-area-top)+1rem)] z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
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
                loading={
                  <div className="flex h-full w-full items-center justify-center text-sm text-white/80">
                    Loading image...
                  </div>
                }
                fallback={<div className="grid h-full place-items-center text-sm text-white">Photo unavailable</div>}
              />
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>

      {/* Delete Confirmation */}
      {deleteTarget && (
        <Modal
          onDismiss={() => !deleteBusy && setDeleteTarget(null)}
          aria-label="Delete message"
          className="flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-sm rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:rounded-2xl">
            <h2 className="text-lg font-bold text-[var(--ink)]">Delete this message?</h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              This removes the message text and any attached photos for everyone in the chat.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2 pb-[env(safe-area-inset-bottom)] sm:pb-0">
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
        </Modal>
      )}

      {/* Block User Confirmation */}
      {blockConfirmOpen && conversation.otherUser && (
        <Modal
          onDismiss={() => !blockBusy && setBlockConfirmOpen(false)}
          aria-label="Block member"
          className="flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] overflow-y-auto overscroll-contain w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:rounded-2xl">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              Block @{conversation.otherUser.username ?? "member"}?
            </h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Blocking hides this direct conversation and prevents new direct message requests. You
              can unblock them anytime from your profile settings.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2 pb-[env(safe-area-inset-bottom)] sm:pb-0">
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
        </Modal>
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
