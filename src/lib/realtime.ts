import { createRealtime, rawSql } from "@neon/realtime/server";
import type { PublicPostRecord } from "@/lib/events";

const secret = process.env.NEON_REALTIME_SECRET;
const dbUrl = process.env.DATABASE_URL;

function getDbName(url?: string): string {
  if (!url) return "neondb";
  try {
    const parsed = new URL(url);
    return parsed.pathname.slice(1) || "neondb";
  } catch {
    return "neondb";
  }
}

export const realtimeServer = secret
  ? createRealtime({
      secret,
      db: getDbName(dbUrl),
    })
  : null;

// Omit p.user_id to prevent correlating anonymous posts with named event photos in DevTools
export const livePostsQuery = rawSql<PublicPostRecord>(`
  SELECT
    p.id,
    NULL::text AS "userId",
    false AS "isOwner",
    COALESCE(NULLIF(TRIM(p.display_name), ''), CASE WHEN p.is_anonymous THEN 'Anonymous Viscan' ELSE 'Student' END) AS "displayName",
    p.is_anonymous AS "isAnonymous",
    p.college_dept AS "collegeDept",
    p.image_url AS "imageUrl",
    p.caption,
    p.post_type AS "postType",
    p.note_color AS "noteColor",
    p.note_recipient AS "noteRecipient",
    p.is_bingo_entry AS "isBingoEntry",
    p.event_id AS "eventId",
    e.slug AS "eventSlug",
    e.name AS "eventBadgeLabel",
    p.created_at AS "createdAt",
    bt.title AS "taskTitle",
    bt.slot_index AS "slotIndex"
  FROM public.posts p
  LEFT JOIN public.bingo_tasks bt ON p.bingo_task_id = bt.id
  LEFT JOIN public.events e ON p.event_id = e.id
  WHERE p.status = 'published'
    AND (
      (p.post_type = 'note' AND p.caption IS NOT NULL AND TRIM(p.caption) != '')
      OR (p.image_url IS NOT NULL AND TRIM(p.image_url) != '')
    )
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT 20
`);
