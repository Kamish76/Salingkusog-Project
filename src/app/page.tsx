import type { CSSProperties } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { AuthButton } from "@/components/auth-button";
import { ScrapbookLandingController } from "@/components/landing/scrapbook-landing-controller";
import type {
  BingoTaskItem,
  UserProgressItem,
  RaffleEntryItem,
} from "@/components/landing/floating-bingo-modal";
import { checkUserConsent } from "@/app/actions/consent";
import { ConsentModal } from "@/components/legal/consent-modal";
import { realtimeServer, livePostsQuery } from "@/lib/realtime";
import {
  DEFAULT_BOARD,
  getEventThemeTokens,
  isValidEventTheme,
  toPublicPost,
  type EventRecord,
  type PublicPostRecord,
} from "@/lib/events";
import type { SealedLiveQuery } from "@neon/realtime/client";

interface HomePageProps {
  searchParams?: Promise<{
    auth?: string;
  }>;
}

export const instant = false;

export default async function HomePage({ searchParams }: HomePageProps) {
  const user = await getCurrentUser();
  const resolvedParams = searchParams ? await searchParams : {};
  const isAuthRequired = resolvedParams.auth === "required";

  const isUuid = Boolean(
    user?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)
  );

  // Fetch active event config, filterable events, board stats, posts, and consent concurrently
  const statsPromise = sql`
    SELECT
      (SELECT count(*) FROM public.posts WHERE status = 'published' AND (
        (post_type = 'note' AND caption IS NOT NULL AND TRIM(caption) != '')
        OR (image_url IS NOT NULL AND TRIM(image_url) != '')
      )) AS total_posts,
      (SELECT count(*) FROM public.posts WHERE status = 'published' AND post_type = 'note' AND caption IS NOT NULL AND TRIM(caption) != '') AS total_notes,
      (SELECT count(*) FROM public.posts WHERE status = 'published' AND post_type != 'note' AND image_url IS NOT NULL AND TRIM(image_url) != '') AS total_photos,
      COALESCE((SELECT current_day FROM public.event_config WHERE key = 'active_event' LIMIT 1), 1) AS current_day,
      COALESCE((SELECT is_event_active FROM public.event_config WHERE key = 'active_event' LIMIT 1), false) AS is_event_active,
      COALESCE((SELECT is_raffle_active FROM public.event_config WHERE key = 'active_event' LIMIT 1), false) AS is_raffle_active,
      (SELECT active_event_id FROM public.event_config WHERE key = 'active_event' LIMIT 1) AS active_event_id
  `;

  const eventsPromise = sql`
    SELECT
      e.id,
      e.slug,
      e.name,
      e.tagline,
      e.theme,
      e.has_bingo,
      e.has_raffle,
      COUNT(p.id)::int AS post_count
    FROM public.events e
    LEFT JOIN public.posts p
      ON p.event_id = e.id
      AND p.status = 'published'
      AND (
        (p.post_type = 'note' AND p.caption IS NOT NULL AND TRIM(p.caption) != '')
        OR (p.image_url IS NOT NULL AND TRIM(p.image_url) != '')
      )
    GROUP BY e.id
    ORDER BY e.created_at DESC
  `;

  const postRowsPromise = sql`
    SELECT
      p.id,
      p.user_id,
      p.is_anonymous,
      p.display_name,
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
      bt.title AS task_title,
      bt.slot_index
    FROM public.posts p
    LEFT JOIN public.bingo_tasks bt ON p.bingo_task_id = bt.id
    LEFT JOIN public.events e ON p.event_id = e.id
    WHERE p.status = 'published'
      AND (
        (p.post_type = 'note' AND p.caption IS NOT NULL AND TRIM(p.caption) != '')
        OR (p.image_url IS NOT NULL AND TRIM(p.image_url) != '')
      )
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT 10
  `;

  const sealedPromise: Promise<SealedLiveQuery<PublicPostRecord> | null> = realtimeServer
    ? realtimeServer.seal({ query: livePostsQuery }).catch((err) => {
        console.warn("Could not seal live posts query:", err);
        return null;
      })
    : Promise.resolve(null);

  const consentPromise =
    user && isUuid
      ? checkUserConsent(user.id)
      : Promise.resolve({ hasConsented: true, consent: null });

  const [statsRows, eventRows, postRows, consentResult, sealedPostsQuery] = await Promise.all([
    statsPromise,
    eventsPromise,
    postRowsPromise,
    consentPromise,
    sealedPromise,
  ]);

  const hasUserConsented = Boolean(consentResult.hasConsented);
  const totalPosts = Number(statsRows[0]?.total_posts || 0);
  const totalPhotos = Number(statsRows[0]?.total_photos || 0);
  const totalNotes = Number(statsRows[0]?.total_notes || 0);
  const currentDay = Number(statsRows[0]?.current_day || 1);
  const isEventActive = Boolean(statsRows[0]?.is_event_active ?? false);
  const isRaffleActive = Boolean(statsRows[0]?.is_raffle_active ?? false);
  const activeEventId: string | null = statsRows[0]?.active_event_id
    ? String(statsRows[0].active_event_id)
    : null;

  const events: EventRecord[] = eventRows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    tagline: r.tagline ? String(r.tagline) : null,
    theme: isValidEventTheme(r.theme) ? r.theme : "vsu",
    hasBingo: Boolean(r.has_bingo),
    hasRaffle: Boolean(r.has_raffle),
    postCount: Number(r.post_count || 0),
  }));

  const activeEvent = activeEventId ? events.find((e) => e.id === activeEventId) ?? null : null;
  const themeTokens = getEventThemeTokens(activeEvent?.theme ?? DEFAULT_BOARD.theme);
  const shouldLoadBingo = Boolean(activeEvent && activeEvent.hasBingo && isEventActive);

  // Only query bingo/raffle tables when an active event enables Bingo
  let tasks: BingoTaskItem[] = [];
  let userProgress: UserProgressItem[] = [];
  let raffleEntries: RaffleEntryItem[] = [];

  if (shouldLoadBingo && activeEvent) {
    const [taskRows, progressRows, raffleRows] = await Promise.all([
      sql`
        SELECT id, slot_index, title, description, category, unlock_day, requires_selfie, is_active
        FROM public.bingo_tasks
        WHERE event_id = ${activeEvent.id}::uuid
        ORDER BY slot_index ASC
      `,
      user && isUuid
        ? sql`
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
              AND bt.event_id = ${activeEvent.id}::uuid
          `
        : Promise.resolve([]),
      user && isUuid && activeEvent.hasRaffle
        ? sql`
            SELECT raffle_code, line_type, line_index
            FROM public.raffle_entries
            WHERE user_id = ${user.id}::uuid
              AND event_id = ${activeEvent.id}::uuid
              AND status != 'disqualified'
            ORDER BY created_at DESC
          `
        : Promise.resolve([]),
    ]);

    tasks = taskRows.map((r) => ({
      id: String(r.id),
      slotIndex: Number(r.slot_index),
      title: String(r.title),
      description: String(r.description),
      category: String(r.category),
      unlockDay: Number(r.unlock_day),
      requiresSelfie: Boolean(r.requires_selfie),
      isActive: Boolean(r.is_active ?? true),
    }));

    userProgress = (progressRows as Record<string, unknown>[]).map((r) => ({
      slotIndex: Number(r.slot_index),
      taskId: String(r.task_id),
      postId: String(r.post_id),
      completedAt: r.completed_at as string | Date,
      imageUrl: (r.image_url as string) || null,
      caption: (r.caption as string) || null,
    }));

    raffleEntries = (raffleRows as Record<string, unknown>[]).map((r) => ({
      raffleCode: String(r.raffle_code),
      lineType: String(r.line_type),
      lineIndex: Number(r.line_index),
    }));
  }

  const posts: PublicPostRecord[] = postRows.map((r) =>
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
      user?.id
    )
  );

  const filterEvents = events.filter((e) => (e.postCount ?? 0) > 0 || e.id === activeEventId);

  const themeVars = {
    "--board-accent": themeTokens.accent,
    "--board-accent-dark": themeTokens.accentDark,
    "--board-accent-soft": themeTokens.accentSoft,
    "--board-accent-border": themeTokens.accentBorder,
  } as CSSProperties;

  return (
    <div
      style={themeVars}
      className="min-h-[100dvh] bg-[#fcf9f5] text-[#1e1b19] flex flex-col font-body relative overflow-x-clip"
    >
      {/* ANCHORED HEADER */}
      <header className="sticky top-0 z-40 w-full border-b border-[#e8ded5] bg-[#fcf9f5]/95 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            <Link href="/" className="flex items-center gap-2 sm:gap-2.5">
              <span className="font-display font-extrabold text-base sm:text-xl tracking-tight text-[#1e1b19]">
                {DEFAULT_BOARD.name}
              </span>
              <span className="text-xs text-[#6e5652] font-body border-l border-[#e8ded5] pl-2 hidden sm:inline truncate max-w-[190px]">
                {activeEvent ? activeEvent.name : DEFAULT_BOARD.subtitle}
              </span>
            </Link>

            {activeEvent && (
              <div
                style={{
                  backgroundColor: themeTokens.badgeBg,
                  color: themeTokens.badgeText,
                  borderColor: themeTokens.badgeBorder,
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-display font-bold px-2.5 py-1 rounded-full border shrink-0"
              >
                <span
                  style={{ backgroundColor: themeTokens.accent }}
                  className="w-1.5 h-1.5 rounded-full"
                />
                <span className="whitespace-nowrap">Event Live</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {user && (
              <>
                <Link
                  href="/gallery"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-full bg-white hover:bg-[#f5ece9] text-[#1e1b19] border border-[#e8ded5] text-xs font-display font-bold transition focus-visible:ring-2 focus-visible:ring-[var(--board-accent)] focus-visible:outline-none shrink-0"
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: themeTokens.accent }}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
                  </svg>
                  <span className="hidden sm:inline">My Gallery</span>
                  <span className="sm:hidden">Gallery</span>
                </Link>
                <span className="text-xs font-display font-semibold text-[#5a413d] hidden md:inline truncate max-w-[100px]">
                  {user.name?.split(" ")[0] ?? "Student"}
                </span>
              </>
            )}

            <AuthButton user={user} />
          </div>
        </div>
      </header>

      {/* MAIN WALL CANVAS */}
      <main className="relative z-10 pt-6 sm:pt-10 pb-24 max-w-6xl mx-auto px-3.5 sm:px-6 flex-1 w-full flex flex-col gap-6 sm:gap-9">
        {isAuthRequired && !user && (
          <div className="relative mx-auto max-w-xl w-full p-4 sm:p-5 rounded-2xl bg-white border border-dashed border-[#c4dcc9] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                style={{ backgroundColor: themeTokens.accentSoft, color: themeTokens.accentDark }}
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
                </svg>
              </div>
              <div>
                <h2 className="font-display font-bold text-sm text-[#1e1b19]">
                  Personal Gallery Access
                </h2>
                <p className="text-xs text-[#5a413d] font-body mt-0.5">
                  Sign in with Google to view and delete your uploaded photos and anonymous notes.
                </p>
              </div>
            </div>
            <div className="shrink-0 w-full sm:w-auto flex justify-end">
              <AuthButton user={null} callbackURL="/gallery" />
            </div>
          </div>
        )}

        {/* HERO */}
        <section className="text-center max-w-4xl mx-auto">
          <h1 className="text-[2rem] sm:text-5xl font-display font-extrabold text-[#1e1b19] tracking-[-0.03em] leading-[1.12] [text-wrap:balance]">
            {activeEvent ? (
              <>
                {activeEvent.name}{" "}
                <span
                  style={{ color: themeTokens.accent }}
                  className="font-handwriting font-normal text-4xl sm:text-[3.6rem] block sm:inline"
                >
                  campus wall
                </span>
              </>
            ) : (
              <>
                {DEFAULT_BOARD.heroTitle}{" "}
                <span
                  style={{ color: themeTokens.accent }}
                  className="font-handwriting font-normal text-4xl sm:text-[3.6rem] block"
                >
                  {DEFAULT_BOARD.heroHighlight}
                </span>
              </>
            )}
          </h1>

          <p className="mt-3 sm:mt-4 text-[#5a413d] font-body text-sm sm:text-base max-w-[60ch] mx-auto leading-relaxed px-2">
            {activeEvent
              ? activeEvent.tagline || `Share photos, candid moments, and anonymous notes for ${activeEvent.name}.`
              : DEFAULT_BOARD.heroDescription}
          </p>

          <p className="mt-3.5 text-xs font-body text-[#6e5652] tabular-nums">
            <span className="font-display font-bold text-[#1e1b19]">{totalPosts}</span>{" "}
            {totalPosts === 1 ? "post" : "posts"} on the wall
            <span className="mx-2 text-[#d8cbc0]">·</span>
            <span>{totalPhotos} {totalPhotos === 1 ? "photo" : "photos"}</span>
            <span className="mx-2 text-[#d8cbc0]">·</span>
            <span>{totalNotes} {totalNotes === 1 ? "note" : "notes"}</span>
          </p>
        </section>

        {/* CONTROLLER & WALL */}
        <section aria-label="Viscan Wall" className="w-full">
          <ScrapbookLandingController
            posts={posts}
            sealedPostsQuery={sealedPostsQuery}
            tasks={tasks}
            userProgress={userProgress}
            raffleEntries={raffleEntries}
            currentDay={currentDay}
            activeEvent={activeEvent}
            filterEvents={filterEvents}
            isEventActive={isEventActive}
            isRaffleActive={isRaffleActive}
            user={
              user
                ? {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                  }
                : null
            }
          />
        </section>
      </main>

      {user && !hasUserConsented && (
        <ConsentModal isOpen={true} userName={user.name} />
      )}

      {/* FOOTER */}
      <footer className="border-t border-[#e8ded5] bg-[#fff8f5] py-8 px-4 text-center text-xs text-[#6e5652] font-body">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3">
            <p className="font-display font-bold text-[#1e1b19]">
              Viscan Wall · Unofficial VSU Campus Board by Studio 402
            </p>
            <span className="hidden sm:inline text-[#d8cbc0]">·</span>
            <span className="font-body text-[#6e5652]">{DEFAULT_BOARD.domain}</span>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#6e5652]">
            <Link href="/privacy" className="hover:text-[#1e1b19] underline decoration-[#d8cbc0] underline-offset-4 hover:decoration-[var(--board-accent)] transition-colors">
              Privacy Notice
            </Link>
            <span>·</span>
            <Link href="/terms" className="hover:text-[#1e1b19] underline decoration-[#d8cbc0] underline-offset-4 hover:decoration-[var(--board-accent)] transition-colors">
              Terms of Use
            </Link>
            <span>·</span>
            <Link href="/rally-rules" className="hover:text-[#1e1b19] underline decoration-[#d8cbc0] underline-offset-4 hover:decoration-[var(--board-accent)] transition-colors">
              Event Rules
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
