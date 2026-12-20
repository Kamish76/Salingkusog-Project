import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { type BingoTaskRecord } from "@/app/actions/bingo-tasks";
import { BingoManagerClient } from "./bingo-manager-client";


export const instant = false;

export default async function DevBingoManagerPage() {
  const user = await getCurrentUser();

  // 1. Fetch live Bingo Challenge tasks scoped to active event (or archived Salingkusog 2026)
  const taskRows = await sql`
    SELECT bt.id, bt.slot_index, bt.title, bt.description, bt.category, bt.unlock_day, bt.requires_selfie, bt.is_active
    FROM public.bingo_tasks bt
    WHERE bt.event_id = COALESCE(
      (SELECT active_event_id FROM public.event_config WHERE key = 'active_event' LIMIT 1),
      (SELECT id FROM public.events WHERE slug = 'salingkusog-2026' LIMIT 1)
    )
    ORDER BY bt.slot_index ASC
  `;

  const tasks: BingoTaskRecord[] = taskRows.map((r) => ({
    id: r.id,
    slotIndex: Number(r.slot_index),
    title: r.title,
    description: r.description,
    category: r.category,
    unlockDay: Number(r.unlock_day),
    requiresSelfie: Boolean(r.requires_selfie),
    isActive: Boolean(r.is_active),
  }));

  // 3. Fetch current event active day and event active status
  const eventConfigRows = await sql`
    SELECT 
      COALESCE(current_day, 1) as current_day,
      COALESCE(is_event_active, true) as is_event_active
    FROM public.event_config 
    WHERE key = 'active_event' 
    LIMIT 1
  `;
  const currentDay = Number(eventConfigRows[0]?.current_day || 1);
  const isEventActive = Boolean(eventConfigRows[0]?.is_event_active ?? true);

  return (
    <BingoManagerClient
      initialTasks={tasks}
      currentDay={currentDay}
      isEventActive={isEventActive}
      userRole={user?.role || "admin"}
    />
  );
}
