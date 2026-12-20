import { redirect } from "next/navigation";
import { getCurrentUser, isSuperAdmin } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isValidEventTheme, type EventRecord } from "@/lib/events";
import { EventsManagerClient } from "./events-manager-client";

export const instant = false;

export default async function DevEventsPage() {
  const user = await getCurrentUser();
  if (!isSuperAdmin(user)) {
    redirect("/dev");
  }

  const [configRows, eventRows] = await Promise.all([
    sql`
      SELECT active_event_id, is_event_active, is_raffle_active, updated_at
      FROM public.event_config
      WHERE key = 'active_event'
      LIMIT 1
    `,
    sql`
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
      LEFT JOIN public.posts p ON p.event_id = e.id AND p.status = 'published'
      GROUP BY e.id
      ORDER BY e.created_at DESC
    `,
  ]);

  const activeEventId: string | null = configRows[0]?.active_event_id
    ? String(configRows[0].active_event_id)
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

  return (
    <EventsManagerClient
      initialEvents={events}
      initialActiveEventId={activeEventId}
    />
  );
}
