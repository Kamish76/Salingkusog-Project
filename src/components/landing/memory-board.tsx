"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  ROTATIONS,
  TAPES,
  PHOTO_ASPECTS,
  formatTimeAgo,
  lockBodyScroll,
  clearStaleBodyScrollLock,
} from "@/lib/polaroid";
import { deleteStudentPostAction, loadMorePostsAction } from "@/app/actions/posts";
import { ReportPhotoModal } from "@/components/legal/report-photo-modal";
import { RealtimePostsProvider } from "./realtime-posts-provider";
import {
  DEFAULT_BOARD,
  STICKY_NOTE_STYLES,
  getEventThemeTokens,
  isValidNoteColor,
  isValidPostContent,
  sanitizeNoteRecipient,
  type EventRecord,
  type NoteColor,
  type PublicPostRecord,
} from "@/lib/events";
import type { SealedLiveQuery } from "@neon/realtime/client";

export type PostRecord = PublicPostRecord;

interface MemoryBoardProps {
  posts: PostRecord[];
  sealedPostsQuery?: SealedLiveQuery<PostRecord> | null;
  filterEvents?: EventRecord[];
  activeEvent?: EventRecord | null;
  isAuthenticated: boolean;
  onOpenUpload: (
    originRect?: { top: number; left: number; width: number; height: number },
    mode?: "photo" | "note"
  ) => void;
  onOpenBingo?: () => void;
}

function normalizeLivePost(raw: unknown): PostRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : "";
  if (!id) return null;
  const postType = (r.postType ?? r.post_type) === "note" ? "note" : "photo";
  const rawColor = r.noteColor ?? r.note_color;
  const noteColor: NoteColor | null =
    postType === "note" ? (isValidNoteColor(rawColor) ? rawColor : "butter") : null;
  const isAnonymous = Boolean(r.isAnonymous ?? r.is_anonymous ?? false);
  const displayNameRaw = r.displayName ?? r.display_name;
  const imageUrlRaw = r.imageUrl ?? r.image_url;
  const captionRaw = r.caption;
  const normalized: PostRecord = {
    id,
    userId: null,
    isOwner: false,
    displayName:
      typeof displayNameRaw === "string" && displayNameRaw.trim()
        ? displayNameRaw.trim()
        : isAnonymous
        ? "Anonymous Viscan"
        : "Student",
    collegeDept: typeof (r.collegeDept ?? r.college_dept) === "string" ? String(r.collegeDept ?? r.college_dept) : null,
    imageUrl: postType === "note" ? null : imageUrlRaw ? String(imageUrlRaw) : null,
    caption: captionRaw ? String(captionRaw) : null,
    postType,
    noteColor,
    noteRecipient: postType === "note" ? sanitizeNoteRecipient((r.noteRecipient ?? r.note_recipient) as string | null) : null,
    isBingoEntry: Boolean(r.isBingoEntry ?? r.is_bingo_entry),
    taskTitle: (r.taskTitle ?? r.task_title) ? String(r.taskTitle ?? r.task_title) : null,
    slotIndex:
      (r.slotIndex ?? r.slot_index) !== null && (r.slotIndex ?? r.slot_index) !== undefined
        ? Number(r.slotIndex ?? r.slot_index)
        : null,
    eventId: (r.eventId ?? r.event_id) ? String(r.eventId ?? r.event_id) : null,
    eventSlug: (r.eventSlug ?? r.event_slug) ? String(r.eventSlug ?? r.event_slug) : null,
    eventBadgeLabel: (r.eventBadgeLabel ?? r.event_badge_label) ? String(r.eventBadgeLabel ?? r.event_badge_label) : null,
    createdAt: (r.createdAt ?? r.created_at ?? new Date().toISOString()) as string | Date,
  };
  return isValidPostContent(normalized) ? normalized : null;
}

function matchesEventFilter(post: PostRecord, filter: string): boolean {
  if (filter === "all") return true;
  if (filter === "general") return !post.eventId && !post.eventSlug;
  return post.eventSlug === filter;
}

export function MemoryBoard({
  posts,
  sealedPostsQuery,
  filterEvents = [],
  activeEvent = null,
  onOpenUpload,
  onOpenBingo,
}: MemoryBoardProps) {
  const themeTokens = getEventThemeTokens(activeEvent?.theme ?? "vsu");

  // Active event filter pill ('all' | 'general' | event slug)
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [filteredInitialPosts, setFilteredInitialPosts] = useState<PostRecord[] | null>(null);
  const [isSwitchingFilter, setIsSwitchingFilter] = useState(false);

  // Prepended realtime posts and dynamically loaded older posts
  const [prependedPosts, setPrependedPosts] = useState<PostRecord[]>([]);
  const [appendedPosts, setAppendedPosts] = useState<PostRecord[]>([]);
  const [pendingRealtimePosts, setPendingRealtimePosts] = useState<PostRecord[]>([]);
  const [remotelyDeletedIds, setRemotelyDeletedIds] = useState<Set<string>>(new Set());
  const lastLiveRowsRef = useRef<Map<string, number> | null>(null);
  const filterRequestIdRef = useRef(0);

  const basePosts = useMemo(
    () => (eventFilter === "all" ? posts : filteredInitialPosts ?? []),
    [eventFilter, posts, filteredInitialPosts]
  );

  const allPosts = useMemo(() => {
    const map = new Map<string, PostRecord>();
    for (const p of prependedPosts) {
      if (matchesEventFilter(p, eventFilter)) map.set(p.id, p);
    }
    for (const p of basePosts) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    for (const p of appendedPosts) {
      if (!map.has(p.id) && matchesEventFilter(p, eventFilter)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [prependedPosts, basePosts, appendedPosts, eventFilter]);

  const [hasMore, setHasMore] = useState<boolean>(posts.length >= 10);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Defensive mount check: clear any leftover body overflow lock from prior route
  useEffect(() => {
    clearStaleBodyScrollLock();
  }, []);

  const handleSelectFilter = async (nextFilter: string) => {
    if (nextFilter === eventFilter) return;
    const reqId = ++filterRequestIdRef.current;
    setEventFilter(nextFilter);
    setAppendedPosts([]);
    setPendingRealtimePosts([]);
    if (nextFilter === "all") {
      setIsSwitchingFilter(false);
      setFilteredInitialPosts(null);
      setHasMore(posts.length >= 10);
      return;
    }
    setIsSwitchingFilter(true);
    try {
      const res = await loadMorePostsAction(null, null, 10, nextFilter);
      if (filterRequestIdRef.current !== reqId) return;
      if (res.success) {
        setFilteredInitialPosts(res.posts);
        setHasMore(res.hasMore);
      } else {
        setFilteredInitialPosts([]);
        setHasMore(false);
      }
    } catch (err) {
      if (filterRequestIdRef.current !== reqId) return;
      console.error("Failed to filter posts:", err);
      setFilteredInitialPosts([]);
      setHasMore(false);
    } finally {
      if (filterRequestIdRef.current === reqId) {
        setIsSwitchingFilter(false);
      }
    }
  };

  // Handle incoming live rows from Neon Realtime
  const handleLivePostsUpdate = useCallback(
    (rawRows: readonly PostRecord[]) => {
      if (!rawRows) return;
      const liveRows = rawRows
        .map((r) => normalizeLivePost(r))
        .filter((r): r is PostRecord => r !== null);
      const liveMap = new Map<string, number>();
      let oldestLiveTs = Infinity;
      for (const row of liveRows) {
        const ts = new Date(row.createdAt).getTime();
        const safeTs = Number.isFinite(ts) ? ts : 0;
        liveMap.set(row.id, safeTs);
        if (safeTs < oldestLiveTs) oldestLiveTs = safeTs;
      }

      if (lastLiveRowsRef.current) {
        const windowFull = liveRows.length >= 20;
        const deletedIds: string[] = [];
        for (const [prevId, prevTs] of lastLiveRowsRef.current.entries()) {
          // Ignore posts evicted past the LIMIT 20 tail when newer posts arrive
          if (!liveMap.has(prevId) && (!windowFull || prevTs > oldestLiveTs)) {
            deletedIds.push(prevId);
          }
        }
        if (deletedIds.length > 0) {
          setRemotelyDeletedIds((prev) => {
            const next = new Set(prev);
            deletedIds.forEach((id) => next.add(id));
            return next;
          });
        }
      }
      lastLiveRowsRef.current = liveMap;

      if (liveRows.length === 0) return;

      const isScrolledDown = typeof window !== "undefined" && window.scrollY > 200;
      const knownIds = new Set([
        ...posts.map((p) => p.id),
        ...(filteredInitialPosts ?? []).map((p) => p.id),
        ...prependedPosts.map((p) => p.id),
        ...appendedPosts.map((p) => p.id),
      ]);

      const incomingNew = liveRows.filter(
        (row) => !knownIds.has(row.id) && matchesEventFilter(row, eventFilter)
      );

      if (incomingNew.length > 0) {
        if (isScrolledDown) {
          setPendingRealtimePosts((curr) => {
            const pendingIds = new Set(curr.map((p) => p.id));
            return [...incomingNew.filter((p) => !pendingIds.has(p.id)), ...curr];
          });
        } else {
          setPrependedPosts((prev) => {
            const prevIds = new Set(prev.map((p) => p.id));
            return [...incomingNew.filter((p) => !prevIds.has(p.id)), ...prev];
          });
        }
      }
    },
    [posts, filteredInitialPosts, prependedPosts, appendedPosts, eventFilter]
  );

  const handleShowPendingPosts = useCallback(() => {
    if (pendingRealtimePosts.length === 0) return;
    setPrependedPosts((prev) => {
      const existing = new Set(prev.map((p) => p.id));
      return [...pendingRealtimePosts.filter((p) => !existing.has(p.id)), ...prev];
    });
    setPendingRealtimePosts([]);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [pendingRealtimePosts]);

  useEffect(() => {
    if (pendingRealtimePosts.length === 0) return;
    const handleScroll = () => {
      if (window.scrollY < 60) handleShowPendingPosts();
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [pendingRealtimePosts.length, handleShowPendingPosts]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || isSwitchingFilter || !hasMore || allPosts.length === 0) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);

    const oldestPost = allPosts[allPosts.length - 1];
    const cursorCreatedAt =
      typeof oldestPost.createdAt === "string"
        ? oldestPost.createdAt
        : oldestPost.createdAt.toISOString();

    try {
      const res = await loadMorePostsAction(cursorCreatedAt, oldestPost.id, 10, eventFilter);
      if (res.success && res.posts) {
        if (!res.hasMore || res.posts.length < 10) setHasMore(false);
        if (res.posts.length > 0) {
          setAppendedPosts((prev) => {
            const existing = new Set([
              ...prev.map((p) => p.id),
              ...basePosts.map((p) => p.id),
              ...prependedPosts.map((p) => p.id),
            ]);
            return [...prev, ...res.posts.filter((p) => !existing.has(p.id))];
          });
        }
      } else {
        setHasMore(false);
      }
    } catch (err) {
      console.error("Failed to load more posts:", err);
      setHasMore(false);
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [isSwitchingFilter, hasMore, allPosts, basePosts, prependedPosts, eventFilter]);

  useEffect(() => {
    if (!hasMore || isLoadingMore || isSwitchingFilter) return;
    const target = sentinelRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "320px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loadMore, hasMore, isLoadingMore, isSwitchingFilter]);

  const [failedPostIds, setFailedPostIds] = useState<Set<string>>(new Set());
  const [selectedPost, setSelectedPost] = useState<PostRecord | null>(null);
  const [modalOriginRect, setModalOriginRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [isModalExpanded, setIsModalExpanded] = useState(false);
  const [isModalClosing, setIsModalClosing] = useState(false);

  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [locallyDeletedIds, setLocallyDeletedIds] = useState<Set<string>>(new Set());
  const [isReportOpen, setIsReportOpen] = useState(false);

  const validPosts = useMemo(
    () =>
      allPosts.filter(
        (p) =>
          isValidPostContent(p) &&
          !failedPostIds.has(p.id) &&
          !locallyDeletedIds.has(p.id) &&
          !remotelyDeletedIds.has(p.id)
      ),
    [allPosts, failedPostIds, locallyDeletedIds, remotelyDeletedIds]
  );

  const [imageOrientations, setImageOrientations] = useState<
    Record<string, "portrait" | "landscape" | "square">
  >({});
  const probedImageIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    validPosts.forEach((p) => {
      if (p.postType === "photo" && p.imageUrl && !probedImageIds.current.has(p.id)) {
        probedImageIds.current.add(p.id);
        const img = new Image();
        const updateOrientation = () => {
          if (img.naturalWidth && img.naturalHeight) {
            const aspect = img.naturalWidth / img.naturalHeight;
            const orientation: "portrait" | "landscape" | "square" =
              aspect > 1.15 ? "landscape" : aspect < 0.88 ? "portrait" : "square";
            setImageOrientations((prev) =>
              prev[p.id] === orientation ? prev : { ...prev, [p.id]: orientation }
            );
          }
        };
        img.onload = updateOrientation;
        img.onerror = () => {
          setFailedPostIds((prev) => {
            if (prev.has(p.id)) return prev;
            const next = new Set(prev);
            next.add(p.id);
            return next;
          });
        };
        img.src = p.imageUrl;
        if (img.complete) updateOrientation();
      }
    });
  }, [validPosts]);

  const handleOpenDetail = (post: PostRecord, e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setModalOriginRect({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    setSelectedPost(post);
    setIsConfirmingDelete(false);
    setDeleteError(null);
    setIsModalClosing(false);
    setIsModalExpanded(false);
  };

  useEffect(() => {
    if (selectedPost && !isModalClosing) {
      const raf = requestAnimationFrame(() => setIsModalExpanded(true));
      return () => cancelAnimationFrame(raf);
    }
  }, [selectedPost, isModalClosing]);

  const handleCloseDetail = useCallback(() => {
    if (isModalClosing) return;
    setIsModalClosing(true);
    setIsModalExpanded(false);
  }, [isModalClosing]);

  const handleModalTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && isModalClosing) {
      setSelectedPost(null);
      setModalOriginRect(null);
      setIsModalClosing(false);
      setIsConfirmingDelete(false);
      setDeleteError(null);
    }
  };

  useEffect(() => {
    if (!selectedPost) return;
    const unlockScroll = lockBodyScroll();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCloseDetail();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      unlockScroll();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedPost, handleCloseDetail]);

  const handleDeletePost = async () => {
    if (!selectedPost || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await deleteStudentPostAction(selectedPost.id);
      if (!res.success) {
        setDeleteError(res.error || "Failed to delete post");
        setIsDeleting(false);
        return;
      }
      setLocallyDeletedIds((prev) => new Set(prev).add(selectedPost.id));
      handleCloseDetail();
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete post");
    } finally {
      setIsDeleting(false);
    }
  };

  const getModalAnimationStyles = (): React.CSSProperties => {
    if (!modalOriginRect || typeof window === "undefined") {
      return {
        transform: isModalExpanded ? "scale(1)" : "scale(0.88)",
        opacity: isModalExpanded ? 1 : 0,
        transition: "transform 380ms cubic-bezier(0.16, 1, 0.3, 1), opacity 250ms ease",
      };
    }
    const deltaX = modalOriginRect.left + modalOriginRect.width / 2 - window.innerWidth / 2;
    const deltaY = modalOriginRect.top + modalOriginRect.height / 2 - window.innerHeight / 2;
    const targetWidth = Math.min(window.innerWidth - 32, 512);
    const scale = Math.max(0.18, Math.min(1, modalOriginRect.width / targetWidth));

    if (!isModalExpanded) {
      return {
        transform: `translate3d(${deltaX}px, ${deltaY}px, 0) scale(${scale})`,
        borderRadius: "16px",
        transition: "transform 380ms cubic-bezier(0.16, 1, 0.3, 1), border-radius 380ms ease, opacity 250ms ease",
      };
    }
    return {
      transform: "translate3d(0, 0, 0) scale(1)",
      borderRadius: "20px",
      transition: "transform 380ms cubic-bezier(0.16, 1, 0.3, 1), border-radius 380ms ease, opacity 250ms ease",
    };
  };

  const renderCard = (post: PostRecord, idx: number, compact: boolean) => {
    const isNote = post.postType === "note";
    const rotation = compact ? "" : ROTATIONS[idx % ROTATIONS.length];
    const tapeClass = isNote
      ? STICKY_NOTE_STYLES[post.noteColor || "butter"].tapeClass
      : TAPES[idx % TAPES.length];
    const isLead = !compact && idx === 0 && validPosts.length > 1 && !isNote;

    if (isNote) {
      const style = STICKY_NOTE_STYLES[post.noteColor || "butter"];
      return (
        <div
          key={post.id}
          onClick={(e) => handleOpenDetail(post, e)}
          role="button"
          tabIndex={0}
          aria-label={`View note${post.noteRecipient ? ` to ${post.noteRecipient}` : ""}`}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleOpenDetail(post, e as unknown as React.MouseEvent<HTMLDivElement>);
            }
          }}
          style={{ backgroundColor: style.bg, borderColor: style.border }}
          className={`scrapbook-card relative border rounded-xl ${
            compact ? "p-3 pt-4 min-h-[140px]" : "p-5 pt-6 min-h-[210px]"
          } flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] ${rotation}`}
        >
          <div
            className={`${tapeClass} ${
              compact ? "w-14 h-3.5 -top-1.5" : "w-20 h-4.5 -top-2"
            } absolute left-1/2 -translate-x-1/2 rounded-xs pointer-events-none z-10 opacity-85`}
          />

          <div className="flex flex-col gap-2">
            {post.noteRecipient && (
              <span
                style={{ backgroundColor: style.recipientBg, color: style.recipientText }}
                className={`self-start px-2 py-0.5 rounded-md font-display font-bold truncate max-w-full ${
                  compact ? "text-[10px]" : "text-xs"
                }`}
              >
                To: {post.noteRecipient}
              </span>
            )}
            <p
              className={`font-body text-[#1e1b19] whitespace-pre-wrap break-words leading-snug ${
                compact
                  ? "text-xs line-clamp-6"
                  : (post.caption?.length || 0) <= 110
                  ? "font-handwriting text-2xl leading-[1.2] line-clamp-6"
                  : "text-sm leading-relaxed line-clamp-7"
              }`}
            >
              {post.caption}
            </p>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-black/8">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`font-display font-bold text-[#3f3532] truncate ${compact ? "text-[10px]" : "text-xs"}`}>
                {post.displayName}
              </span>
              {post.eventBadgeLabel && !compact && (
                <span className="px-1.5 py-0.5 rounded bg-white/75 text-[#3f3532] text-[10px] font-display font-semibold shrink-0 border border-black/8">
                  {post.eventBadgeLabel}
                </span>
              )}
            </div>
            <span className={`font-body text-[#5e514d] shrink-0 ${compact ? "text-[9px]" : "text-[11px]"}`}>
              {formatTimeAgo(post.createdAt)}
            </span>
          </div>
        </div>
      );
    }

    const orientation = imageOrientations[post.id] || "landscape";
    const photoAspect = isLead ? "aspect-[16/10]" : PHOTO_ASPECTS[orientation];

    return (
      <div
        key={post.id}
        onClick={(e) => handleOpenDetail(post, e)}
        role="button"
        tabIndex={0}
        aria-label={`View memory by ${post.displayName}`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleOpenDetail(post, e as unknown as React.MouseEvent<HTMLDivElement>);
          }
        }}
        className={`scrapbook-card relative bg-white border border-[#e8ded5] rounded-xl ${
          compact ? "p-2.5 pb-3.5" : "p-3.5 pb-5 sm:p-4 sm:pb-6"
        } flex flex-col justify-between cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] ${
          isLead ? "sm:col-span-2 lg:col-span-2" : "col-span-1"
        } ${rotation}`}
      >
        <div
          className={`${tapeClass} ${
            compact ? "w-14 h-3.5 -top-1.5" : "w-24 h-5 -top-2.5"
          } absolute left-1/2 -translate-x-1/2 rounded-xs pointer-events-none z-10 opacity-90`}
        />

        <div>
          <div className={`${photoAspect} bg-stone-100 rounded-lg overflow-hidden ${compact ? "mb-2" : "mb-3"} relative transition-[aspect-ratio] duration-300`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.imageUrl || ""}
              alt={post.caption || "Campus photo"}
              loading={idx < 4 ? "eager" : "lazy"}
              fetchPriority={idx < 2 ? "high" : "auto"}
              decoding="async"
              onError={() => {
                setFailedPostIds((prev) => {
                  if (prev.has(post.id)) return prev;
                  const next = new Set(prev);
                  next.add(post.id);
                  return next;
                });
              }}
              onLoad={(e) => {
                const target = e.currentTarget;
                if (target.naturalWidth && target.naturalHeight) {
                  const aspect = target.naturalWidth / target.naturalHeight;
                  const detected: "portrait" | "landscape" | "square" =
                    aspect > 1.15 ? "landscape" : aspect < 0.88 ? "portrait" : "square";
                  setImageOrientations((prev) =>
                    prev[post.id] === detected ? prev : { ...prev, [post.id]: detected }
                  );
                }
              }}
              className="w-full h-full object-cover select-none"
            />

            {post.taskTitle && (
              <span
                className={`absolute ${
                  compact ? "bottom-1.5 left-1.5 text-[9px] px-1.5 py-0.5 max-w-[92%]" : "bottom-2 left-2 text-[11px] px-2.5 py-1"
                } truncate rounded bg-[#1e1b19]/85 text-white font-display font-medium`}
              >
                Slot #{post.slotIndex !== null ? post.slotIndex + 1 : ""} · {post.taskTitle}
              </span>
            )}
          </div>

          <div className={`flex items-center justify-between gap-1.5 ${compact ? "mb-1" : "mb-1.5"}`}>
            <span className={`font-display font-bold text-[#1e1b19] leading-tight truncate ${compact ? "text-xs" : "text-sm"}`}>
              {post.displayName}
            </span>
            <span className={`font-body text-[#6e5652] shrink-0 ${compact ? "text-[10px]" : "text-[11px]"}`}>
              {formatTimeAgo(post.createdAt)}
            </span>
          </div>

          {post.eventBadgeLabel && (
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md bg-[#f5ece9] text-[#5a413d] border border-[#e8ded5] font-display font-semibold ${compact ? "text-[9px] mb-1" : "text-[10px] mb-1.5"}`}>
              {post.eventBadgeLabel}
            </span>
          )}

          {post.caption && (
            <p className={`font-body text-[#5a413d] leading-snug ${compact ? "text-[11px] line-clamp-3" : "text-xs sm:text-[13px]"}`}>
              {post.caption}
            </p>
          )}
        </div>
      </div>
    );
  };

  const selectedNoteStyle =
    selectedPost?.postType === "note"
      ? STICKY_NOTE_STYLES[selectedPost.noteColor || "butter"]
      : null;

  return (
    <RealtimePostsProvider sealedQuery={sealedPostsQuery} onLivePosts={handleLivePostsUpdate}>
      {pendingRealtimePosts.length > 0 && (
        <div className="sticky top-20 z-40 flex justify-center w-full pointer-events-none -mb-3">
          <button
            onClick={handleShowPendingPosts}
            type="button"
            style={{ backgroundColor: themeTokens.accent }}
            className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-full text-white font-display font-bold text-xs shadow-lg transition active:scale-95 cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5 12 3m0 0 7.5 7.5M12 3v18" />
            </svg>
            <span>
              {pendingRealtimePosts.length} new {pendingRealtimePosts.length === 1 ? "post" : "posts"} · View
            </span>
          </button>
        </div>
      )}

      <div className="w-full max-w-6xl mx-auto flex flex-col gap-5 sm:gap-6">
        {/* WALL HEADER & FILTER PILLS */}
        <div className="flex flex-col gap-3 pb-3 border-b border-[#e8ded5]">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="font-display font-extrabold text-xl text-[#1e1b19] tracking-tight">
                {eventFilter === "all"
                  ? "The Wall"
                  : eventFilter === "general"
                  ? "Campus Board"
                  : filterEvents.find((e) => e.slug === eventFilter)?.name || "Event Wall"}
              </h2>
              <p className="font-body text-xs text-[#6e5652] tabular-nums">
                {isSwitchingFilter
                  ? "Filtering wall..."
                  : `${validPosts.length} ${validPosts.length === 1 ? "entry" : "entries"} shown`}
              </p>
            </div>

            <div className="flex items-center gap-2 ml-auto shrink-0">
              {onOpenBingo && (
                <button
                  onClick={onOpenBingo}
                  type="button"
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-white hover:bg-[#fdfbf9] text-[#1e1b19] border border-[#e8ded5] font-display text-xs font-bold transition focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] focus-visible:outline-none active:scale-95 cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" style={{ color: themeTokens.accent }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                  </svg>
                  <span>3×3 Card</span>
                </button>
              )}

              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onOpenUpload({ top: r.top, left: r.left, width: r.width, height: r.height }, "note");
                }}
                type="button"
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:px-3.5 min-h-[40px] rounded-lg bg-[#fef5d4] hover:bg-[#f9ecba] text-[#6f3f09] border border-[#e9d594] font-display text-xs font-bold transition focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] focus-visible:outline-none active:scale-95 cursor-pointer"
              >
                <span className="sm:hidden">Note</span>
                <span className="hidden sm:inline">Write Note</span>
              </button>

              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onOpenUpload({ top: r.top, left: r.left, width: r.width, height: r.height }, "photo");
                }}
                type="button"
                style={{ backgroundColor: themeTokens.accent }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-white font-display text-xs font-bold hover:opacity-92 transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--board-accent)] focus-visible:outline-none active:scale-95 cursor-pointer shrink-0"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                <span>Pin Photo</span>
              </button>
            </div>
          </div>

          {/* Horizontal Event Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 whitespace-nowrap">
            {[
              { key: "all", label: "All" },
              { key: "general", label: "Campus Board" },
              ...filterEvents.map((ev) => ({ key: ev.slug, label: ev.name })),
            ].map((pill) => {
              const isActive = eventFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => handleSelectFilter(pill.key)}
                  style={
                    isActive
                      ? { backgroundColor: themeTokens.accent, borderColor: themeTokens.accent }
                      : undefined
                  }
                  className={`px-3 py-1.5 rounded-full text-xs font-display font-bold border transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] ${
                    isActive
                      ? "text-white"
                      : "bg-white text-[#5a413d] border-[#e8ded5] hover:border-[#cbbcb0] hover:text-[#1e1b19]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* WALL GRID OR EMPTY STATE */}
        {isSwitchingFilter ? (
          <div className="w-full py-16 flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-[#5a413d] font-display text-xs bg-white px-4 py-2 rounded-full border border-[#e8ded5]">
              <div
                style={{ borderColor: themeTokens.accent, borderTopColor: "transparent" }}
                className="w-3.5 h-3.5 border-2 rounded-full animate-spin"
              />
              <span>Loading posts...</span>
            </div>
          </div>
        ) : validPosts.length === 0 ? (
          <div className="w-full my-4 sm:my-6 p-8 sm:p-14 rounded-2xl bg-white border border-[#e8ded5] text-center flex flex-col items-center justify-center relative overflow-hidden">
            <div className="washi-tape-butter w-24 h-4.5 absolute -top-2 left-1/2 -translate-x-1/2 opacity-80" />
            <h3 className="font-display font-extrabold text-lg sm:text-2xl text-[#1e1b19] tracking-tight">
              {eventFilter === "general"
                ? "No everyday campus posts yet"
                : eventFilter === "all"
                ? DEFAULT_BOARD.emptyTitle
                : "No posts in this event yet"}
            </h3>
            <p className="font-body text-xs sm:text-sm text-[#5a413d] mt-2 max-w-md leading-relaxed">
              {DEFAULT_BOARD.emptyDescription}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onOpenUpload({ top: r.top, left: r.left, width: r.width, height: r.height }, "photo");
                }}
                type="button"
                style={{ backgroundColor: themeTokens.accent }}
                className="px-5 py-2.5 min-h-[44px] rounded-xl text-white font-display font-bold text-xs transition hover:opacity-92 active:scale-95 cursor-pointer"
              >
                Pin a Photo
              </button>
              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onOpenUpload({ top: r.top, left: r.left, width: r.width, height: r.height }, "note");
                }}
                type="button"
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#fef5d4] hover:bg-[#f9ecba] text-[#6f3f09] border border-[#e9d594] font-display font-bold text-xs transition active:scale-95 cursor-pointer"
              >
                Write a Sticky Note
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile 2-column grid */}
            <div className="grid grid-cols-2 gap-2.5 items-start sm:hidden">
              <div className="flex flex-col gap-2.5">
                {validPosts.filter((_, i) => i % 2 === 0).map((post, colIdx) => renderCard(post, colIdx * 2, true))}
              </div>
              <div className="flex flex-col gap-2.5">
                {validPosts.filter((_, i) => i % 2 === 1).map((post, colIdx) => renderCard(post, colIdx * 2 + 1, true))}
              </div>
            </div>

            {/* Tablet & desktop grid */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7 items-start">
              {validPosts.map((post, idx) => renderCard(post, idx, false))}
            </div>
          </>
        )}

        {/* INFINITE SCROLL SENTINEL */}
        {validPosts.length > 0 && (
          <div ref={sentinelRef} className="w-full py-8 flex flex-col items-center justify-center">
            {isLoadingMore ? (
              <div className="flex items-center gap-2.5 text-[#5a413d] font-display text-xs bg-white px-4 py-2 rounded-full border border-[#e8ded5]">
                <div
                  style={{ borderColor: themeTokens.accent, borderTopColor: "transparent" }}
                  className="w-3.5 h-3.5 border-2 rounded-full animate-spin"
                />
                <span>Loading more posts...</span>
              </div>
            ) : hasMore ? (
              <button
                type="button"
                onClick={loadMore}
                className="px-4 py-2 rounded-full bg-white hover:bg-[#f5ece9] text-[#5a413d] hover:text-[#1e1b19] border border-[#e8ded5] font-display text-xs font-bold transition cursor-pointer"
              >
                Load older posts
              </button>
            ) : validPosts.length >= 10 ? (
              <p className="font-body text-xs text-[#6e5652]">
                You&apos;ve reached the bottom of the wall.
              </p>
            ) : null}
          </div>
        )}

        {/* EXPANDED DETAIL MODAL (Photo Polaroid or Sticky Note) */}
        {selectedPost && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedPost.caption || "Wall post"}
            onClick={handleCloseDetail}
            onTransitionEnd={handleModalTransitionEnd}
            style={{
              opacity: isModalExpanded ? 1 : 0,
              transition: "opacity 260ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-3.5 sm:p-6 bg-stone-950/75 backdrop-blur-xs select-none overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...getModalAnimationStyles(),
                ...(selectedNoteStyle
                  ? { backgroundColor: selectedNoteStyle.bg, borderColor: selectedNoteStyle.border }
                  : {}),
              }}
              className={`relative w-full max-w-lg ${
                selectedNoteStyle ? "" : "bg-white border-[#e8ded5]"
              } border rounded-2xl shadow-2xl p-4 sm:p-6 pb-5 flex flex-col max-h-[92dvh] overflow-hidden will-change-transform`}
            >
              <div
                className={`${
                  selectedNoteStyle ? selectedNoteStyle.tapeClass : themeTokens.tapeClass
                } w-28 h-5 absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-xs pointer-events-none z-20 opacity-90`}
              />

              <div className="flex items-center justify-between pb-3 shrink-0 gap-2">
                <div className="flex items-center gap-1.5 truncate">
                  {selectedPost.taskTitle ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-[#fff8f5] text-[#8e4e14] border border-[#f4a261]/40 shrink-0 font-body">
                      Slot #{selectedPost.slotIndex !== null ? selectedPost.slotIndex + 1 : ""} · {selectedPost.taskTitle}
                    </span>
                  ) : selectedPost.eventBadgeLabel ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-white/80 text-[#5a413d] border border-black/10 shrink-0 font-display">
                      {selectedPost.eventBadgeLabel}
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-black/6 text-[#4b3f3c] shrink-0 font-display">
                      {selectedPost.postType === "note" ? "Anonymous Note" : "Campus Photo"}
                    </span>
                  )}
                </div>

                <button
                  onClick={handleCloseDetail}
                  type="button"
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-lg bg-black/8 hover:bg-black/15 text-[#1e1b19] flex items-center justify-center text-sm font-bold transition focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] focus-visible:outline-none cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto flex flex-col gap-3.5 pr-0.5">
                {selectedPost.postType === "note" && selectedNoteStyle ? (
                  <div className="py-4 px-2 flex flex-col gap-3">
                    {selectedPost.noteRecipient && (
                      <span
                        style={{
                          backgroundColor: selectedNoteStyle.recipientBg,
                          color: selectedNoteStyle.recipientText,
                        }}
                        className="self-start px-3 py-1 rounded-md font-display font-bold text-sm"
                      >
                        To: {selectedPost.noteRecipient}
                      </span>
                    )}
                    <p
                      className={`text-[#1e1b19] whitespace-pre-wrap break-words ${
                        (selectedPost.caption?.length || 0) <= 140
                          ? "font-handwriting text-3xl sm:text-4xl leading-tight"
                          : "font-body text-base sm:text-lg leading-relaxed"
                      }`}
                    >
                      {selectedPost.caption}
                    </p>
                  </div>
                ) : (
                  <div className="relative w-full rounded-xl overflow-hidden bg-stone-100 border border-[#e8ded5] flex items-center justify-center max-h-[58vh]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedPost.imageUrl || ""}
                      alt={selectedPost.caption || "Campus photo"}
                      className="w-full h-auto max-h-[58vh] object-contain select-none"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      style={{
                        backgroundColor: selectedNoteStyle ? "rgba(255,255,255,0.65)" : themeTokens.accentSoft,
                        color: selectedNoteStyle ? "#3f3532" : themeTokens.accentDark,
                      }}
                      className="w-8 h-8 rounded-full flex items-center justify-center font-display font-bold text-xs shrink-0"
                    >
                      {selectedPost.displayName.charAt(0).toUpperCase()}
                    </div>
                    <span className="font-display font-bold text-sm text-[#1e1b19] truncate">
                      {selectedPost.displayName}
                    </span>
                  </div>
                  <span className="font-body text-xs text-[#5e514d] shrink-0">
                    {formatTimeAgo(selectedPost.createdAt)}
                  </span>
                </div>

                {selectedPost.postType === "photo" && selectedPost.caption && (
                  <p className="font-body text-xs sm:text-sm text-[#1e1b19] leading-relaxed whitespace-pre-wrap">
                    {selectedPost.caption}
                  </p>
                )}

                {deleteError && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs text-center font-body">
                    {deleteError}
                  </div>
                )}
              </div>

              <div className="mt-3.5 pt-3 border-t border-black/10 flex flex-col sm:flex-row items-center justify-between gap-2.5 shrink-0">
                <button
                  onClick={() => setIsReportOpen(true)}
                  type="button"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[#5a413d] hover:text-[#b4281e] hover:bg-red-50/70 font-display font-medium text-xs transition cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
                  </svg>
                  <span>{selectedPost.postType === "note" ? "Report Note" : "Report Photo"}</span>
                </button>

                {selectedPost.isOwner && (
                  <div className="w-full sm:w-auto flex items-center justify-end">
                    {!isConfirmingDelete ? (
                      <button
                        onClick={() => setIsConfirmingDelete(true)}
                        type="button"
                        className="w-full sm:w-auto px-3 py-1.5 rounded-lg text-red-700 hover:bg-red-50 font-display font-medium text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                        </svg>
                        <span>Delete Post</span>
                      </button>
                    ) : (
                      <div className="w-full p-2 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2">
                        <span className="font-body text-xs text-red-800 font-medium">Delete permanently?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={handleDeletePost}
                            disabled={isDeleting}
                            type="button"
                            className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-display font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting ? "Deleting..." : "Delete"}
                          </button>
                          <button
                            onClick={() => setIsConfirmingDelete(false)}
                            disabled={isDeleting}
                            type="button"
                            className="px-2.5 py-1 rounded-lg bg-white text-stone-700 font-display font-medium text-xs border border-stone-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {selectedPost && (
          <ReportPhotoModal
            isOpen={isReportOpen}
            onClose={() => setIsReportOpen(false)}
            postId={selectedPost.id}
            onReported={() => {
              setLocallyDeletedIds((prev) => new Set([...prev, selectedPost.id]));
              handleCloseDetail();
            }}
          />
        )}
      </div>
    </RealtimePostsProvider>
  );
}
