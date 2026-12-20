"use client";

import { useState } from "react";
import { MemoryBoard, type PostRecord } from "./memory-board";
import type { SealedLiveQuery } from "@neon/realtime/client";
import {
  FloatingBingoModal,
  type BingoTaskItem,
  type UserProgressItem,
  type RaffleEntryItem,
} from "./floating-bingo-modal";
import { UploadMemoryModal } from "./upload-memory-modal";
import { AuthButton } from "@/components/auth-button";
import { getEventThemeTokens, type EventRecord } from "@/lib/events";

interface ScrapbookLandingControllerProps {
  posts: PostRecord[];
  sealedPostsQuery?: SealedLiveQuery<PostRecord> | null;
  tasks: BingoTaskItem[];
  userProgress: UserProgressItem[];
  raffleEntries: RaffleEntryItem[];
  currentDay: number;
  activeEvent: EventRecord | null;
  filterEvents: EventRecord[];
  isEventActive?: boolean;
  isRaffleActive?: boolean;
  user: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export function ScrapbookLandingController({
  posts,
  sealedPostsQuery,
  tasks,
  userProgress,
  raffleEntries,
  currentDay,
  activeEvent,
  filterEvents,
  isEventActive = false,
  isRaffleActive = false,
  user,
}: ScrapbookLandingControllerProps) {
  const [isBingoOpen, setIsBingoOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadInitialMode, setUploadInitialMode] = useState<"photo" | "note">("photo");
  const [preselectedTaskId, setPreselectedTaskId] = useState<string | undefined>(undefined);
  const [uploadOriginRect, setUploadOriginRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [uploadSource, setUploadSource] = useState<"bingo" | "board">("board");

  const themeTokens = getEventThemeTokens(activeEvent?.theme ?? "vsu");
  const showBingo = Boolean(activeEvent && activeEvent.hasBingo && isEventActive && tasks.length > 0);

  const handleOpenUpload = (
    taskId?: string,
    originRect?: { top: number; left: number; width: number; height: number },
    source: "bingo" | "board" = "board",
    mode: "photo" | "note" = "photo"
  ) => {
    setPreselectedTaskId(taskId);
    setUploadOriginRect(originRect || null);
    setUploadSource(source);
    setUploadInitialMode(taskId ? "photo" : mode);
    setIsUploadOpen(true);
  };

  const handleCloseUpload = () => {
    setIsUploadOpen(false);
    setUploadOriginRect(null);
    setUploadSource("board");
  };

  const completedCount = userProgress.length;
  const remainingTasks = Math.max(0, 9 - completedCount);
  const completedSlotSet = new Set(userProgress.map((p) => p.slotIndex));

  return (
    <div className="w-full flex flex-col gap-8 sm:gap-10">
      {/* PRIMARY ACTION CARD */}
      <div className="w-full max-w-xl mx-auto">
        {user ? (
          showBingo && activeEvent ? (
            <div className="relative p-5 sm:p-6 rounded-2xl bg-white border border-[#e8ded5] flex flex-col gap-4">
              <div className={`${themeTokens.tapeClass} w-24 h-4 absolute -top-2 left-1/2 -translate-x-1/2 rounded-xs opacity-85 pointer-events-none`} />

              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#1e1b19] tracking-tight">
                    {user.name?.split(" ")[0] ?? "Student"}&apos;s {activeEvent.name} Card
                  </h2>
                </div>
                <div
                  style={{
                    backgroundColor: themeTokens.badgeBg,
                    color: themeTokens.badgeText,
                    borderColor: themeTokens.badgeBorder,
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-display font-bold text-xs shrink-0 tabular-nums"
                >
                  <span style={{ backgroundColor: themeTokens.accent }} className="w-1.5 h-1.5 rounded-full" />
                  <span>{completedCount} of 9</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-3 py-2.5 rounded-xl bg-[#fcf9f5] border border-[#e8ded5]">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    style={completedSlotSet.has(idx) ? { backgroundColor: themeTokens.accent } : undefined}
                    className={`flex-1 h-2 rounded-full transition-colors ${
                      completedSlotSet.has(idx) ? "" : "bg-[#e8ded5]"
                    }`}
                    title={`Slot ${idx + 1}: ${completedSlotSet.has(idx) ? "Completed" : "Pending"}`}
                  />
                ))}
              </div>

              <p className="text-xs font-body text-[#5a413d] leading-relaxed">
                {completedCount >= 9
                  ? "All 9 slots stamped. Open your card to review or export it as a keepsake."
                  : `Upload ${remainingTasks} more ${remainingTasks === 1 ? "photo" : "photos"} to finish your 3×3 ${activeEvent.name} card.`}
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={() => setIsBingoOpen(true)}
                  type="button"
                  style={{ backgroundColor: themeTokens.accent }}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 min-h-[44px] rounded-xl text-white font-display font-bold text-sm hover:opacity-92 transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--board-accent)]"
                >
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                  </svg>
                  <span>{completedCount > 0 ? "Continue 3×3 Card" : "Open 3×3 Card"}</span>
                </button>
                <button
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    handleOpenUpload(undefined, r, "board", "note");
                  }}
                  type="button"
                  className="flex items-center justify-center gap-2 py-2.5 px-4 min-h-[44px] rounded-xl bg-[#fef5d4] hover:bg-[#f9ecba] text-[#6f3f09] border border-[#e9d594] font-display font-bold text-sm transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--board-accent)]"
                >
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                  </svg>
                  <span>Write a Note</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="relative p-4 sm:p-5 rounded-2xl bg-white border border-[#e8ded5] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
              <div className={`${themeTokens.tapeClass} w-24 h-4 absolute -top-2 left-1/2 -translate-x-1/2 rounded-xs opacity-85 pointer-events-none`} />

              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  handleOpenUpload(undefined, r, "board", "photo");
                }}
                type="button"
                style={{ backgroundColor: themeTokens.accent }}
                className="flex-1 flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] rounded-xl text-white font-display font-bold text-sm hover:opacity-92 transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--board-accent)]"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                </svg>
                <span>Pin a Photo</span>
              </button>

              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  handleOpenUpload(undefined, r, "board", "note");
                }}
                type="button"
                className="flex-1 flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] rounded-xl bg-[#fef5d4] hover:bg-[#f9ecba] text-[#6f3f09] border border-[#e9d594] font-display font-bold text-sm transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--board-accent)]"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                </svg>
                <span>Write a Sticky Note</span>
              </button>
            </div>
          )
        ) : (
          <div className="relative p-5 sm:p-6 rounded-2xl bg-white border border-[#e8ded5] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className={`${themeTokens.tapeClass} w-24 h-4 absolute -top-2 left-1/2 -translate-x-1/2 rounded-xs opacity-85 pointer-events-none`} />

            <div className="flex-1 text-center sm:text-left pt-1">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-[#1e1b19] tracking-tight">
                Post anonymously to the wall
              </h2>
              <p className="text-xs font-body text-[#5a413d] mt-1 leading-relaxed">
                Google Sign-In stays hidden from the public board. Your name defaults to <strong className="text-[#1e1b19]">Anonymous Viscan</strong>.
              </p>
            </div>

            <div className="shrink-0 w-full sm:w-auto flex flex-col items-center sm:items-end gap-1">
              <AuthButton
                user={null}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-[var(--board-accent)] hover:bg-[var(--board-accent-dark)] text-white font-display font-bold text-sm transition active:scale-95 cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* CENTRAL WALL */}
      <MemoryBoard
        posts={posts}
        sealedPostsQuery={sealedPostsQuery}
        filterEvents={filterEvents}
        activeEvent={activeEvent}
        isAuthenticated={Boolean(user)}
        onOpenUpload={(rect, mode) => handleOpenUpload(undefined, rect, "board", mode ?? "photo")}
        onOpenBingo={showBingo ? () => setIsBingoOpen(true) : undefined}
      />

      {/* BINGO DOCK (only when active event enables Bingo) */}
      {showBingo && (
        <FloatingBingoModal
          isAuthenticated={Boolean(user)}
          tasks={tasks}
          userProgress={userProgress}
          raffleEntries={raffleEntries}
          currentDay={currentDay}
          isEventActive={isEventActive}
          isRaffleActive={Boolean(activeEvent?.hasRaffle && isRaffleActive)}
          isOpen={isBingoOpen}
          onOpenChange={setIsBingoOpen}
          isUploadOpen={isUploadOpen}
          onSelectTaskToUpload={(taskId, rect) => handleOpenUpload(taskId, rect, "bingo", "photo")}
          user={user}
        />
      )}

      {/* UNIFIED PHOTO / STICKY NOTE COMPOSER */}
      <UploadMemoryModal
        isOpen={isUploadOpen}
        onClose={handleCloseUpload}
        originRect={uploadOriginRect}
        returnToBingo={uploadSource === "bingo"}
        initialMode={uploadInitialMode}
        activeEvent={activeEvent}
        isAuthenticated={Boolean(user)}
        currentDay={currentDay}
        isEventActive={isEventActive}
        isRaffleActive={Boolean(activeEvent?.hasRaffle && isRaffleActive)}
        bingoTasks={tasks.map((t) => ({
          id: t.id,
          slotIndex: t.slotIndex,
          title: t.title,
          description: t.description,
          unlockDay: t.unlockDay,
          isActive: t.isActive,
        }))}
        preselectedTaskId={preselectedTaskId}
      />
    </div>
  );
}
