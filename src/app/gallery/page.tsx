import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { AuthButton } from "@/components/auth-button";
import { PersonalGalleryView } from "@/components/gallery/personal-gallery-view";
import type { PostRecord } from "@/components/landing/memory-board";
import {
  DEFAULT_BOARD,
  getEventThemeTokens,
  isValidEventTheme,
  toPublicPost,
  type EventRecord,
} from "@/lib/events";


import type { BingoTaskItem, UserProgressItem } from "@/components/landing/floating-bingo-modal";

export const instant = false;

export const metadata: Metadata = {
  title: "My Scrapbook",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PersonalGalleryPage() {
  const user = await getCurrentUser();

  if (!user || !user.id) {
    redirect("/?auth=required");
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id);
  if (!isUuid) {
    redirect("/?auth=invalid");
  }

  // Fetch initial gallery data concurrently to eliminate sequential waterfall latency
  const configPromise = sql`
    SELECT
      ec.active_event_id,
      COALESCE(ec.current_day, 1) as current_day,
      COALESCE(ec.is_event_active, false) as is_event_active,
      COALESCE(ec.is_raffle_active, false) as is_raffle_active,
      e.slug AS active_event_slug,
      e.name AS active_event_name,
      e.tagline AS active_event_tagline,
      e.theme AS active_event_theme,
      COALESCE(e.has_bingo, false) AS active_event_has_bingo,
      COALESCE(e.has_raffle, false) AS active_event_has_raffle
    FROM public.event_config ec
    LEFT JOIN public.events e ON ec.active_event_id = e.id
    WHERE ec.key = 'active_event'
    LIMIT 1
  `;

  const postRowsPromise = sql`
    SELECT
      p.id,
      p.user_id,
      p.is_anonymous,
      COALESCE(p.display_name, 'Anonymous Viscan') as display_name,
      p.college_dept,
      p.image_url,
      p.caption,
      p.post_type,
      p.note_color,
      p.note_recipient,
      p.is_bingo_entry,
      p.event_id,
      e.slug AS event_slug,
      e.name AS event_badge_label,
      p.created_at,
      bt.title as task_title,
      bt.slot_index
    FROM public.posts p
    LEFT JOIN public.bingo_tasks bt ON p.bingo_task_id = bt.id
    LEFT JOIN public.events e ON p.event_id = e.id
    WHERE p.user_id = ${user.id}::uuid
      AND p.status = 'published'
      AND (
        (p.post_type = 'note' AND p.caption IS NOT NULL AND TRIM(p.caption) != '')
        OR (p.image_url IS NOT NULL AND TRIM(p.image_url) != '')
      )
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT 50
  `;

  const taskRowsPromise = sql`
    SELECT bt.id, bt.slot_index, bt.title, bt.description, bt.category, bt.unlock_day, bt.requires_selfie, bt.is_active
    FROM public.bingo_tasks bt
    WHERE bt.event_id = COALESCE(
      (SELECT active_event_id FROM public.event_config WHERE key = 'active_event' LIMIT 1),
      (SELECT id FROM public.events WHERE slug = 'salingkusog-2026' LIMIT 1)
    )
    ORDER BY bt.slot_index ASC
  `;

  const progressRowsPromise = sql`
    SELECT
      bt.slot_index,
      ubp.task_id,
      ubp.post_id,
      ubp.completed_at,
      p.image_url,
      p.caption
    FROM public.user_bingo_progress ubp
    JOIN public.bingo_tasks bt ON ubp.task_id = bt.id
    LEFT JOIN public.posts p ON ubp.post_id = p.id
    WHERE ubp.user_id = ${user.id}::uuid
      AND bt.event_id = COALESCE(
        (SELECT active_event_id FROM public.event_config WHERE key = 'active_event' LIMIT 1),
        (SELECT id FROM public.events WHERE slug = 'salingkusog-2026' LIMIT 1)
      )
  `;

  const consentPromise = sql`
    SELECT agreed_promotional_use
    FROM public.user_consents
    WHERE user_id = ${user.id}::uuid
    LIMIT 1
  `;

  const [configRows, postRows, taskRows, progressRows, consentRows] = await Promise.all([
    configPromise,
    postRowsPromise,
    taskRowsPromise,
    progressRowsPromise,
    consentPromise,
  ]);

  const currentDay = Number(configRows[0]?.current_day || 1);
  const isEventActive = Boolean(configRows[0]?.is_event_active ?? false);
  const isRaffleActive = Boolean(configRows[0]?.is_raffle_active ?? false);
  const agreedPromotionalUse = Boolean(consentRows[0]?.agreed_promotional_use);

  const activeEvent: EventRecord | null = configRows[0]?.active_event_id
    ? {
        id: String(configRows[0].active_event_id),
        slug: String(configRows[0].active_event_slug || "event"),
        name: String(configRows[0].active_event_name || "Campus Event"),
        tagline: configRows[0].active_event_tagline ? String(configRows[0].active_event_tagline) : null,
        theme: isValidEventTheme(configRows[0].active_event_theme) ? configRows[0].active_event_theme : "vsu",
        hasBingo: Boolean(configRows[0].active_event_has_bingo),
        hasRaffle: Boolean(configRows[0].active_event_has_raffle),
      }
    : null;
  const themeTokens = getEventThemeTokens(activeEvent?.theme ?? "vsu");

  const posts: PostRecord[] = postRows.map((r) =>
    toPublicPost(
      {
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        isAnonymous: Boolean(r.is_anonymous),
        displayName: r.display_name ? String(r.display_name) : null,
        collegeDept: r.college_dept ? String(r.college_dept) : null,
        imageUrl: r.image_url ? String(r.image_url) : null,
        caption: r.caption ? String(r.caption) : null,
        postType: r.post_type ? String(r.post_type) : "photo",
        noteColor: r.note_color ? String(r.note_color) : null,
        noteRecipient: r.note_recipient ? String(r.note_recipient) : null,
        isBingoEntry: Boolean(r.is_bingo_entry),
        eventId: r.event_id ? String(r.event_id) : null,
        eventSlug: r.event_slug ? String(r.event_slug) : null,
        eventBadgeLabel: r.event_badge_label ? String(r.event_badge_label) : null,
        taskTitle: r.task_title ? String(r.task_title) : null,
        slotIndex: r.slot_index !== null && r.slot_index !== undefined ? Number(r.slot_index) : null,
        createdAt: r.created_at,
      },
      user.id
    )
  );

  const tasks: BingoTaskItem[] = taskRows.map((r) => ({
    id: r.id,
    slotIndex: Number(r.slot_index),
    title: r.title,
    description: r.description,
    category: r.category,
    unlockDay: Number(r.unlock_day),
    requiresSelfie: Boolean(r.requires_selfie),
    isActive: Boolean(r.is_active ?? true),
  }));

  const userProgress: UserProgressItem[] = progressRows.map((r) => ({
    slotIndex: Number(r.slot_index),
    taskId: r.task_id,
    postId: r.post_id,
    completedAt: r.completed_at,
    imageUrl: r.image_url || null,
    caption: r.caption || null,
  }));

  return (
    <div className="min-h-[100dvh] flex flex-col justify-between selection:bg-[#ffdad5] selection:text-[#b4281e] overflow-x-clip">
      {/* HEADER NAVIGATION */}
      <header className="sticky top-0 z-30 w-full backdrop-blur-md bg-[#fcf9f5]/90 border-b border-[#e8ded5]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-full bg-white hover:bg-[#f5ece9] text-[#1e1b19] border border-[#e8ded5] text-xs font-display font-bold transition shadow-2xs active:scale-95 shrink-0"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
              </svg>
              <span className="hidden sm:inline">Campus Board</span>
              <span className="sm:hidden">Board</span>
            </Link>

            <span className="text-xs text-[#6e5652] font-body border-l border-[#e8ded5] pl-2.5 hidden sm:inline">
              {DEFAULT_BOARD.name}
            </span>
          </div>

          {/* Right Status & Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div
              style={{
                backgroundColor: themeTokens.badgeBg,
                color: themeTokens.badgeText,
                borderColor: themeTokens.badgeBorder,
              }}
              className="hidden sm:flex items-center gap-1.5 text-xs font-display font-bold px-2.5 py-1 rounded-full border"
            >
              <span style={{ backgroundColor: themeTokens.accent }} className="w-1.5 h-1.5 rounded-full" />
              <span className="whitespace-nowrap">{activeEvent ? activeEvent.name : "My Gallery"}</span>
            </div>

            <span className="text-xs font-display font-semibold text-[#5a413d] hidden md:inline truncate max-w-[100px]">
              {user.name?.split(" ")[0] ?? "Student"}
            </span>

            <AuthButton user={user} callbackURL="/gallery" />
          </div>
        </div>
      </header>

      {/* MAIN GALLERY VIEW */}
      <main className="relative z-10 pt-6 sm:pt-8 pb-20 max-w-6xl mx-auto px-4 sm:px-6 flex-1 w-full">
        <PersonalGalleryView
          posts={posts}
          user={{
            id: user.id,
            name: user.name ?? "Student",
            email: user.email ?? "",
          }}
          currentDay={currentDay}
          isEventActive={isEventActive}
          isRaffleActive={isRaffleActive}
          tasks={tasks}
          userProgress={userProgress}
          agreedPromotionalUse={agreedPromotionalUse}
          activeEvent={activeEvent}
        />
      </main>

      {/* FOOTER */}
      <footer className="border-t border-[#e8ded5] bg-[#fff8f5] py-8 px-4 text-center text-xs text-[#8e706c] font-body">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3">
            <p className="font-display font-bold text-stone-700">
              Viscan Wall · Unofficial VSU Campus Board by Studio 402
            </p>
            <span className="hidden sm:inline text-[#e8ded5]">·</span>
            <p className="text-[#6e5652]">
              {DEFAULT_BOARD.domain}
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#8e706c]">
            <Link href="/privacy" className="hover:text-[#1e1b19] underline decoration-[#e8ded5] hover:decoration-[#ff5e4d] transition-colors">
              Privacy Notice
            </Link>
            <span>•</span>
            <Link href="/terms" className="hover:text-[#1e1b19] underline decoration-[#e8ded5] hover:decoration-[#ff5e4d] transition-colors">
              Terms of Use
            </Link>
            <span>•</span>
            <Link href="/rally-rules" className="hover:text-[#1e1b19] underline decoration-[#e8ded5] hover:decoration-[#ff5e4d] transition-colors">
              Rally Rules
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
