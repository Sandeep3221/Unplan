"use client";

import { Modal } from "@/components/ui/modal";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { memberKey, useMemberIdentity } from "@/hooks/member-queries";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowCounterClockwise,
  ChatCircle,
  DotsThree,
  Flag,
  Heart,
  Image as ImageIcon,
  Megaphone,
  PaperPlaneRight,
  PencilSimple,
  PushPin,
  Trash,
  User,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { ReportSheet } from "@/components/features/report-sheet";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import { Button } from "@/components/ui/button";
import { formatExperienceDate } from "@/lib/date-time";
import { Z_INDEX } from "@/lib/z-index";
import {
  createCommunityPost,
  createPostComment,
  deleteCommunityPost,
  deletePostComment,
  likeCommunityPost,
  listCommunityPosts,
  listPostComments,
  unlikeCommunityPost,
  updateCommunityPost,
  uploadPostMedia,
} from "@/services/communities";
import { resolveApiMediaUrl } from "@/services/experiences";
import type {
  CommunityCommentItem,
  CommunityDetail,
  CommunityFeedResponse,
  CommunityPostItem,
  CommunityPostType,
} from "@/types/community";

type LoadState = "loading" | "error" | "success";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function CommunityFeed({
  community,
  signedIn = false,
}: {
  community: CommunityDetail;
  signedIn?: boolean;
}) {
  const reduce = useReducedMotion();
  const client = useQueryClient();
  const identity = useMemberIdentity();
  const feedKey = memberKey(identity, "community-feed", community.id);
  const isPrivate = community.visibility === "PRIVATE";

  const feedQuery = useInfiniteQuery({
    queryKey: feedKey,
    queryFn: ({ pageParam, signal }) => listCommunityPosts(community.id, pageParam, true, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.hasMore ? last.pagination.page + 1 : undefined),
    staleTime: isPrivate ? 0 : 20_000,
    gcTime: 60_000,
    refetchOnMount: "always",
    meta: { restricted: isPrivate },
  });

  const posts = feedQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const hasMore = feedQuery.hasNextPage;
  const loadingMore = feedQuery.isFetchingNextPage;
  const error = feedQuery.error instanceof Error ? feedQuery.error.message : "";
  const loadState: LoadState =
    feedQuery.isPending || (feedQuery.isFetching && !feedQuery.data)
      ? "loading"
      : feedQuery.isError && !feedQuery.isFetchNextPageError
        ? "error"
        : "success";

  function updateFeedPosts(updater: (items: CommunityPostItem[]) => CommunityPostItem[]) {
    client.setQueryData<InfiniteData<CommunityFeedResponse>>(feedKey, (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({ ...page, items: updater(page.items) })),
      }
    );
  }

  // Composer state
  const [composerText, setComposerText] = useState("");
  const [composerType, setComposerType] = useState<CommunityPostType>("DISCUSSION");
  const [composerPinned, setComposerPinned] = useState(false);
  const [composerPhoto, setComposerPhoto] = useState<File | null>(null);
  const [composerPhotoPreview, setComposerPhotoPreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState("");

  // Post actions / editing state
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [likingIds, setLikingIds] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState("");

  // Comment sheet state
  const [commentTarget, setCommentTarget] = useState<CommunityPostItem | null>(null);
  const [comments, setComments] = useState<CommunityCommentItem[]>([]);
  const [commentsState, setCommentsState] = useState<LoadState>("loading");
  const [commentsError, setCommentsError] = useState("");
  const [commentText, setCommentText] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentsTick, setCommentsTick] = useState(0);
  const [reportTarget, setReportTarget] = useState<{
    targetType: "COMMUNITY_POST" | "COMMUNITY_COMMENT";
    targetId: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (composerPhotoPreview) URL.revokeObjectURL(composerPhotoPreview);
    };
  }, [composerPhotoPreview]);

  useEffect(() => {
    if (!commentTarget) return;
    let active = true;
    listPostComments(community.id, commentTarget.id, 1, true)
      .then((res) => {
        if (!active) return;
        setComments(res.items);
        setCommentsError("");
        setCommentsState("success");
      })
      .catch((err) => {
        if (!active) return;
        setComments([]);
        setCommentsError(err instanceof Error ? err.message : "Could not load comments.");
        setCommentsState("error");
      });
    return () => {
      active = false;
    };
  }, [community.id, commentTarget, commentsTick]);

  function loadMorePosts() {
    if (!feedQuery.isFetching && hasMore) {
      void feedQuery.fetchNextPage({ cancelRefetch: false });
    }
  }

  function handleSelectPhoto(file: File | null) {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setComposerError("Photos must be JPEG, PNG, or WebP.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setComposerError("Photo must be 5 MB or smaller.");
      return;
    }
    setComposerError("");
    setComposerPhoto(file);
    setComposerPhotoPreview(URL.createObjectURL(file));
  }

  async function handlePublishPost(event: React.FormEvent) {
    event.preventDefault();
    if (posting) return;
    const trimmed = composerText.trim();
    if (!trimmed) {
      setComposerError("Write something before posting.");
      return;
    }
    setPosting(true);
    setComposerError("");
    try {
      const created = await createCommunityPost(community.id, {
        content: trimmed,
        type: community.canModerate ? composerType : "DISCUSSION",
        isPinned: community.canModerate ? composerPinned : false,
      });
      if (composerPhoto) {
        await uploadPostMedia(community.id, created.id, composerPhoto);
      }
      setComposerText("");
      setComposerType("DISCUSSION");
      setComposerPinned(false);
      setComposerPhoto(null);
      setComposerPhotoPreview(null);
      void feedQuery.refetch();
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not publish post.");
    } finally {
      setPosting(false);
    }
  }

  async function handleToggleLike(post: CommunityPostItem) {
    if (!community.canPost || likingIds[post.id]) return;
    const nextLiked = !post.likedByMe;
    const prevCount = post.likeCount;
    setLikingIds((prev) => ({ ...prev, [post.id]: true }));
    updateFeedPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? { ...item, likedByMe: nextLiked, likeCount: Math.max(0, prevCount + (nextLiked ? 1 : -1)) }
          : item
      )
    );
    try {
      const res = nextLiked
        ? await likeCommunityPost(community.id, post.id)
        : await unlikeCommunityPost(community.id, post.id);
      updateFeedPosts((prev) =>
        prev.map((item) =>
          item.id === post.id ? { ...item, likedByMe: res.likedByMe, likeCount: res.likeCount } : item
        )
      );
    } catch (err) {
      updateFeedPosts((prev) =>
        prev.map((item) =>
          item.id === post.id ? { ...item, likedByMe: !nextLiked, likeCount: prevCount } : item
        )
      );
      setActionError(err instanceof Error ? err.message : "Could not update like.");
    } finally {
      setLikingIds((prev) => {
        const next = { ...prev };
        delete next[post.id];
        return next;
      });
    }
  }

  async function handleSaveEdit(postId: string) {
    if (editBusy || !editDraft.trim()) return;
    setEditBusy(true);
    setActionError("");
    try {
      const updated = await updateCommunityPost(community.id, postId, {
        content: editDraft.trim(),
      });
      updateFeedPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      setEditingPostId(null);
      setEditDraft("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update post.");
    } finally {
      setEditBusy(false);
    }
  }

  async function handleTogglePin(post: CommunityPostItem) {
    setOpenMenuId(null);
    setActionError("");
    try {
      await updateCommunityPost(community.id, post.id, { isPinned: !post.isPinned });
      void feedQuery.refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update pin status.");
    }
  }

  async function handleDeletePost(postId: string) {
    setOpenMenuId(null);
    setActionError("");
    try {
      await deleteCommunityPost(community.id, postId);
      updateFeedPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not delete post.");
    }
  }

  async function handleCreateComment(event: React.FormEvent) {
    event.preventDefault();
    if (!commentTarget || commentSubmitting || !commentText.trim()) return;
    setCommentSubmitting(true);
    try {
      const created = await createPostComment(community.id, commentTarget.id, commentText.trim());
      setComments((prev) => [...prev, created]);
      setCommentText("");
      updateFeedPosts((prev) =>
        prev.map((p) =>
          p.id === commentTarget.id ? { ...p, commentCount: p.commentCount + 1 } : p
        )
      );
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : "Could not post comment.");
    } finally {
      setCommentSubmitting(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!commentTarget) return;
    try {
      await deletePostComment(community.id, commentTarget.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      updateFeedPosts((prev) =>
        prev.map((p) =>
          p.id === commentTarget.id
            ? { ...p, commentCount: Math.max(0, p.commentCount - 1) }
            : p
        )
      );
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : "Could not delete comment.");
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      {community.status === "ARCHIVED" && (
        <div className="rounded-2xl bg-[var(--surface-subtle)] px-4 py-3 text-xs font-medium text-[var(--ink-secondary)]">
          This community is archived. Historical posts remain visible in read-only mode.
        </div>
      )}

      {/* Compact Composer */}
      {community.canPost && (
        <form
          onSubmit={handlePublishPost}
          className="grid gap-3 border-b border-[var(--border)] pb-5"
        >
          <textarea
            rows={3}
            maxLength={2000}
            aria-label="Write a community post"
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            placeholder="Share a trail condition, meetup idea, or update with members..."
            className="w-full resize-none rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-base md:text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />

          {composerPhotoPreview && (
            <div className="relative aspect-[16/10] max-h-56 w-full overflow-hidden rounded-2xl bg-[var(--surface-subtle)]">
              <Image
                unoptimized
                src={composerPhotoPreview}
                alt="Selected post photo"
                fill
                className="object-cover"
              />
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => {
                  setComposerPhoto(null);
                  setComposerPhotoPreview(null);
                }}
                className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white"
              >
                <X className="h-4 w-4" weight="bold" aria-hidden="true" />
              </button>
            </div>
          )}

          {composerError && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {composerError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--surface-subtle)] px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]">
                <ImageIcon className="h-4 w-4" weight="regular" aria-hidden="true" />
                <span>Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleSelectPhoto(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>

              {community.canModerate && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setComposerType((t) => (t === "ANNOUNCEMENT" ? "DISCUSSION" : "ANNOUNCEMENT"))
                    }
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                      composerType === "ANNOUNCEMENT"
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <Megaphone className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                    <span>Announcement</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerPinned((v) => !v)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                      composerPinned
                        ? "bg-[var(--ink)] text-[var(--canvas)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <PushPin className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                    <span>Pin</span>
                  </button>
                </>
              )}
            </div>

            <Button type="submit" variant="primary" size="sm" busy={posting}>
              <PaperPlaneRight className="h-3.5 w-3.5" weight="fill" aria-hidden="true" />
              <span>{posting ? "Posting..." : "Post"}</span>
            </Button>
          </div>
        </form>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
        >
          <WarningCircle className="h-4 w-4 shrink-0" weight="fill" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {loadState === "loading" && (
        <div className="divide-y divide-[var(--border)]" role="status" aria-label="Loading posts">
          {[1, 2, 3].map((row) => (
            <div key={row} className="grid gap-3 py-5">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
                <div className="h-4 w-32 animate-pulse rounded bg-[var(--surface-tint)]" />
              </div>
              <div className="h-14 w-full animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
            </div>
          ))}
        </div>
      )}

      {loadState === "error" && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5 sm:flex-row sm:items-center"
        >
          <p className="text-sm font-semibold text-[var(--ink)]">{error}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void feedQuery.refetch();
            }}
          >
            <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {loadState === "success" && posts.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">No posts yet</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {community.canPost
              ? "Start the conversation with a short note or photo above."
              : "Posts from members will show up here."}
          </p>
        </div>
      )}

      {loadState === "success" && posts.length > 0 && (
        <div className="divide-y divide-[var(--border)]">
          {posts.map((post) => {
            const authorName =
              post.author.displayName ||
              (post.author.username ? `@${post.author.username}` : "Member");
            const profileHref = post.author.username ? `/users/${post.author.username}` : null;
            const mediaUrl = resolveApiMediaUrl(post.media?.url);
            const hasActions = post.canEdit || post.canDelete || post.canPin;
            const canReportPost = signedIn && !post.canEdit;

            return (
              <article key={post.id} className="grid gap-3 py-5 first:pt-1">
                {(post.isPinned || post.type === "ANNOUNCEMENT") && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    {post.isPinned && (
                      <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                        <PushPin className="h-3 w-3" weight="fill" aria-hidden="true" />
                        <span>Pinned</span>
                      </span>
                    )}
                    {post.type === "ANNOUNCEMENT" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[var(--accent)]">
                        <Megaphone className="h-3 w-3" weight="fill" aria-hidden="true" />
                        <span>Announcement</span>
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] text-[var(--ink-muted)]">
                      {post.author.profileImageUrl ? (
                        <Image
                          unoptimized
                          referrerPolicy="no-referrer"
                          src={resolveApiMediaUrl(post.author.profileImageUrl)!}
                          alt={authorName}
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <User className="h-4 w-4" weight="regular" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {profileHref ? (
                          <Link
                            href={profileHref}
                            className="truncate text-sm font-bold text-[var(--ink)] hover:text-[var(--accent)]"
                          >
                            {authorName}
                          </Link>
                        ) : (
                          <span className="truncate text-sm font-bold text-[var(--ink)]">
                            {authorName}
                          </span>
                        )}
                        {post.author.role && post.author.role !== "MEMBER" && (
                          <span className="text-[11px] font-semibold text-[var(--accent)]">
                            · {post.author.role === "OWNER" ? "Owner" : "Mod"}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {formatExperienceDate(post.createdAt)}
                      </p>
                    </div>
                  </div>

                  {(hasActions || canReportPost) && (
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="Post actions"
                        onClick={() => setOpenMenuId((id) => (id === post.id ? null : post.id))}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <DotsThree className="h-5 w-5" weight="bold" aria-hidden="true" />
                      </button>

                      {openMenuId === post.id && (
                        <div
                          style={{ zIndex: Z_INDEX.dropdown }}
                          className="absolute right-0 mt-1 w-44 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-elevated)]"
                        >
                          {post.canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setEditingPostId(post.id);
                                setEditDraft(post.content);
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                            >
                              <PencilSimple className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                              <span>Edit post</span>
                            </button>
                          )}
                          {post.canPin && (
                            <button
                              type="button"
                              onClick={() => handleTogglePin(post)}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                            >
                              <PushPin className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                              <span>{post.isPinned ? "Unpin post" : "Pin post"}</span>
                            </button>
                          )}
                          {post.canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeletePost(post.id)}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                            >
                              <Trash className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          )}
                          {canReportPost && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setReportTarget({
                                  targetType: "COMMUNITY_POST",
                                  targetId: post.id,
                                  label: "post",
                                });
                              }}
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                            >
                              <Flag className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                              <span>Report post</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {editingPostId === post.id ? (
                  <div className="grid gap-2">
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)]"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={editBusy}
                        onClick={() => setEditingPostId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        busy={editBusy}
                        onClick={() => handleSaveEdit(post.id)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="max-w-[65ch] whitespace-pre-line text-sm [overflow-wrap:anywhere] leading-relaxed text-[var(--ink-secondary)]">
                    {post.content}
                  </p>
                )}

                {mediaUrl && (
                  <div className="relative aspect-[16/10] w-full max-w-xl overflow-hidden rounded-2xl bg-[var(--surface-subtle)] ring-1 ring-inset ring-black/5 dark:ring-white/10">
                    {community.visibility === "PRIVATE" ? (
                      <AuthorizedMediaImage
                        apiPath={post.media?.url}
                        alt="Community post photo"
                        sizes="(max-width: 768px) 100vw, 600px"
                      />
                    ) : (
                      <Image
                        unoptimized
                        src={mediaUrl}
                        alt="Community post photo"
                        fill
                        sizes="(max-width: 768px) 100vw, 600px"
                        className="object-cover"
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center gap-4 pt-1">
                  <button
                    type="button"
                    disabled={!community.canPost || Boolean(likingIds[post.id])}
                    onClick={() => handleToggleLike(post)}
                    aria-pressed={post.likedByMe}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors ${
                      post.likedByMe
                        ? "text-[var(--accent)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    } disabled:opacity-65`}
                  >
                    <Heart
                      className="h-4 w-4"
                      weight={post.likedByMe ? "fill" : "regular"}
                      aria-hidden="true"
                    />
                    <span>{post.likeCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCommentsState("loading");
                      setCommentsError("");
                      setCommentTarget(post);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
                  >
                    <ChatCircle className="h-4 w-4" weight="regular" aria-hidden="true" />
                    <span>
                      {post.commentCount}{" "}
                      {post.commentCount === 1 ? "comment" : "comments"}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                busy={loadingMore}
                onClick={loadMorePosts}
              >
                {loadingMore ? "Loading..." : "Show older posts"}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Comment Interaction Bottom Sheet */}
      <AnimatePresence>
        {commentTarget && (
          <Modal
            onDismiss={() => setCommentTarget(null)}
            aria-labelledby="comments-sheet-title"
            className="flex items-end justify-center sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.16 }}
              onClick={() => setCommentTarget(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />

            <motion.div
              initial={reduce ? { opacity: 1 } : { y: 40, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex max-h-[84dvh] w-full max-w-lg flex-col rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-elevated)] sm:rounded-3xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
                <h2 id="comments-sheet-title" className="text-base font-bold text-[var(--ink)]">
                  Comments
                </h2>
                <button
                  type="button"
                  aria-label="Close comments"
                  onClick={() => setCommentTarget(null)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--ink)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4">
                {commentsState === "loading" && (
                  <div className="grid gap-3 py-2" role="status">
                    <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
                    <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
                  </div>
                )}

                {commentsState === "error" && (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--danger-soft)] p-3 text-xs">
                    <span className="text-[var(--danger)]">{commentsError}</span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setCommentsState("loading");
                        setCommentsTick((n) => n + 1);
                      }}
                    >
                      Retry
                    </Button>
                  </div>
                )}

                {commentsState === "success" && comments.length === 0 && (
                  <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                    No comments yet.
                  </p>
                )}

                {commentsState === "success" && comments.length > 0 && (
                  <div className="divide-y divide-[var(--border)]">
                    {comments.map((comment) => {
                      const cName =
                        comment.author.displayName ||
                        (comment.author.username ? `@${comment.author.username}` : "Member");
                      return (
                        <div key={comment.id} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[var(--ink)]">
                              {cName}{" "}
                              <span className="font-normal text-[var(--ink-muted)]">
                                · {formatExperienceDate(comment.createdAt)}
                              </span>
                            </p>
                            <p className="mt-1 whitespace-pre-line text-sm [overflow-wrap:anywhere] text-[var(--ink-secondary)]">
                              {comment.content}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {signedIn && !comment.canDelete && (
                              <button
                                type="button"
                                aria-label="Report comment"
                                onClick={() =>
                                  setReportTarget({
                                    targetType: "COMMUNITY_COMMENT",
                                    targetId: comment.id,
                                    label: "comment",
                                  })
                                }
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                              >
                                <Flag className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                              </button>
                            )}
                            {comment.canDelete && (
                              <button
                                type="button"
                                aria-label="Delete comment"
                                onClick={() => handleDeleteComment(comment.id)}
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                              >
                                <Trash className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {community.canPost && (
                <form
                  onSubmit={handleCreateComment}
                  className="flex min-w-0 items-center gap-2 border-t border-[var(--border)] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
                >
                  <input
                    type="text"
                    maxLength={500}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment..."
                    className="h-10 flex-1 rounded-full border border-[var(--border)] bg-[var(--canvas)] px-4 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    busy={commentSubmitting}
                    disabled={!commentText.trim()}
                  >
                    Send
                  </Button>
                </form>
              )}
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>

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
