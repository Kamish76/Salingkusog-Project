"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isSuperAdmin } from "@/lib/auth";
import { sql } from "@/lib/db";
import { recordActivityLog } from "@/lib/activity-logger";
import { isValidEventTheme, slugifyEventName, type EventRecord } from "@/lib/events";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EventActionResult {
  success: boolean;
  error?: string;
  event?: EventRecord;
}

const STARTER_EVENT_BINGO_SLOTS = [
  { slotIndex: 0, title: "Opening Moment", description: "Capture the vibe as the event kicks off.", category: "spirit", unlockDay: 1 },
  { slotIndex: 1, title: "Squad Snapshot", description: "Take a photo with your friends or org crew.", category: "spirit", unlockDay: 1 },
  { slotIndex: 2, title: "Best Booth / Corner", description: "Snap your favorite spot or booth on campus.", category: "booth", unlockDay: 1 },
  { slotIndex: 3, title: "Event Outfit", description: "Show off your fit or campus colors.", category: "culture", unlockDay: 1 },
  { slotIndex: 4, title: "Candid Laugh", description: "Catch an unposed moment worth remembering.", category: "spirit", unlockDay: 1 },
  { slotIndex: 5, title: "Campus Snack Run", description: "Document the food or drink carrying the day.", category: "booth", unlockDay: 1 },
  { slotIndex: 6, title: "Golden Hour Shot", description: "Find the best light around VSU.", category: "culture", unlockDay: 1 },
  { slotIndex: 7, title: "Stage / Crowd Energy", description: "Snap the crowd or stage highlights.", category: "sports", unlockDay: 1 },
  { slotIndex: 8, title: "Core Memory", description: "One last frame to sum up the event.", category: "spirit", unlockDay: 1 },
];

async function ensureEventBingoSlots(eventId: string) {
  const existing = await sql`
    SELECT count(*)::int AS total
    FROM public.bingo_tasks
    WHERE event_id = ${eventId}::uuid
  `;
  if (Number(existing[0]?.total || 0) > 0) return;

  await sql.transaction(
    STARTER_EVENT_BINGO_SLOTS.map(
      (slot) => sql`
        INSERT INTO public.bingo_tasks (event_id, slot_index, title, description, category, unlock_day, requires_selfie, is_active)
        VALUES (${eventId}::uuid, ${slot.slotIndex}, ${slot.title}, ${slot.description}, ${slot.category}, ${slot.unlockDay}, false, true)
        ON CONFLICT (event_id, slot_index) DO NOTHING
      `
    )
  );
}

function revalidateEventRoutes() {
  revalidatePath("/");
  revalidatePath("/gallery");
  revalidatePath("/dev");
  revalidatePath("/dev/events");
  revalidatePath("/dev/tools/bingo");
  revalidatePath("/dev/tools/raffle");
}

/**
 * Create or update a campus event mode. Restricted to SuperAdmin.
 */
export async function saveEventAction(formData: FormData): Promise<EventActionResult> {
  const caller = await getCurrentUser();
  if (!caller || !isSuperAdmin(caller)) {
    return { success: false, error: "Unauthorized: SuperAdmin role required." };
  }

  const rawId = formData.get("id")?.toString().trim() || "";
  const name = formData.get("name")?.toString().trim() || "";
  const tagline = formData.get("tagline")?.toString().trim() || "";
  const rawTheme = formData.get("theme")?.toString().trim() || "vsu";
  const hasBingo = formData.get("hasBingo") === "true" || formData.get("hasBingo") === "on";
  const hasRaffle = formData.get("hasRaffle") === "true" || formData.get("hasRaffle") === "on";

  if (name.length < 2 || name.length > 120) {
    return { success: false, error: "Event name must be between 2 and 120 characters." };
  }
  if (tagline.length > 200) {
    return { success: false, error: "Tagline cannot exceed 200 characters." };
  }
  const theme = isValidEventTheme(rawTheme) ? rawTheme : "vsu";

  try {
    let row;
    if (rawId) {
      if (!UUID_REGEX.test(rawId)) {
        return { success: false, error: "Invalid event ID." };
      }
      const updated = await sql`
        UPDATE public.events
        SET
          name = ${name},
          tagline = ${tagline || null},
          theme = ${theme},
          has_bingo = ${hasBingo},
          has_raffle = ${hasRaffle},
          updated_at = now()
        WHERE id = ${rawId}::uuid
        RETURNING id, slug, name, tagline, theme, has_bingo, has_raffle
      `;
      if (updated.length === 0) {
        return { success: false, error: "Event not found." };
      }
      row = updated[0];

      // Keep event_config raffle toggle aligned if editing the currently active event
      await sql`
        UPDATE public.event_config
        SET is_raffle_active = ${hasRaffle}, updated_at = now(), updated_by = ${caller.id}::uuid
        WHERE key = 'active_event' AND active_event_id = ${rawId}::uuid
      `;
    } else {
      const baseSlug = slugifyEventName(name) || `event-${Date.now().toString(36)}`;
      const existingSlug = await sql`
        SELECT id FROM public.events WHERE slug = ${baseSlug} LIMIT 1
      `;
      const slug = existingSlug.length > 0 ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

      const inserted = await sql`
        INSERT INTO public.events (slug, name, tagline, theme, has_bingo, has_raffle)
        VALUES (${slug}, ${name}, ${tagline || null}, ${theme}, ${hasBingo}, ${hasRaffle})
        RETURNING id, slug, name, tagline, theme, has_bingo, has_raffle
      `;
      row = inserted[0];
    }

    if (hasBingo && row?.id) {
      await ensureEventBingoSlots(String(row.id));
    }

    await recordActivityLog({
      actionType: "EVENT_STATUS_TOGGLE",
      category: "admin",
      actorId: caller.id,
      actorName: caller.name,
      actorEmail: caller.email,
      actorRole: caller.role,
      targetId: String(row.id),
      targetType: "system",
      description: `${rawId ? "Updated" : "Created"} event "${name}" (theme=${theme}, bingo=${hasBingo}, raffle=${hasRaffle})`,
      metadata: { slug: row.slug, theme, hasBingo, hasRaffle },
    });

    revalidateEventRoutes();

    return {
      success: true,
      event: {
        id: String(row.id),
        slug: String(row.slug),
        name: String(row.name),
        tagline: row.tagline ? String(row.tagline) : null,
        theme: isValidEventTheme(row.theme) ? row.theme : "vsu",
        hasBingo: Boolean(row.has_bingo),
        hasRaffle: Boolean(row.has_raffle),
      },
    };
  } catch (err: unknown) {
    console.error("saveEventAction error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to save event.",
    };
  }
}

/**
 * Switch the live campus wall to a specific event, or pass null to return to Default Viscan Wall.
 * Restricted to SuperAdmin.
 */
export async function setActiveEventAction(eventId: string | null): Promise<EventActionResult> {
  const caller = await getCurrentUser();
  if (!caller || !isSuperAdmin(caller)) {
    return { success: false, error: "Unauthorized: SuperAdmin role required." };
  }

  try {
    if (eventId === null) {
      await sql`
        UPDATE public.event_config
        SET
          active_event_id = NULL,
          is_event_active = false,
          is_raffle_active = false,
          updated_at = now(),
          updated_by = ${caller.id}::uuid
        WHERE key = 'active_event'
      `;

      await recordActivityLog({
        actionType: "EVENT_STATUS_TOGGLE",
        category: "system",
        actorId: caller.id,
        actorName: caller.name,
        actorEmail: caller.email,
        actorRole: caller.role,
        targetId: "active_event",
        targetType: "system",
        description: `Switched live board back to Default Viscan Wall (no active event)`,
      });

      revalidateEventRoutes();
      return { success: true };
    }

    if (!UUID_REGEX.test(eventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const rows = await sql`
      SELECT id, slug, name, tagline, theme, has_bingo, has_raffle
      FROM public.events
      WHERE id = ${eventId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) {
      return { success: false, error: "Event not found." };
    }

    const evt = rows[0];
    if (evt.has_bingo) {
      await ensureEventBingoSlots(String(evt.id));
    }

    await sql`
      UPDATE public.event_config
      SET
        active_event_id = ${evt.id}::uuid,
        is_event_active = true,
        is_raffle_active = ${Boolean(evt.has_raffle)},
        updated_at = now(),
        updated_by = ${caller.id}::uuid
      WHERE key = 'active_event'
    `;

    await recordActivityLog({
      actionType: "EVENT_STATUS_TOGGLE",
      category: "system",
      actorId: caller.id,
      actorName: caller.name,
      actorEmail: caller.email,
      actorRole: caller.role,
      targetId: String(evt.id),
      targetType: "system",
      description: `Activated event mode "${evt.name}" on Viscan Wall`,
      metadata: { slug: evt.slug, hasBingo: Boolean(evt.has_bingo), hasRaffle: Boolean(evt.has_raffle) },
    });

    revalidateEventRoutes();
    return {
      success: true,
      event: {
        id: String(evt.id),
        slug: String(evt.slug),
        name: String(evt.name),
        tagline: evt.tagline ? String(evt.tagline) : null,
        theme: isValidEventTheme(evt.theme) ? evt.theme : "vsu",
        hasBingo: Boolean(evt.has_bingo),
        hasRaffle: Boolean(evt.has_raffle),
      },
    };
  } catch (err: unknown) {
    console.error("setActiveEventAction error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to switch active event.",
    };
  }
}
