-- Migration: 0009_campus_events_and_notes.sql
-- Description: Multi-event support (Viscan Wall default mode + toggleable events),
--              sticky notes with optional To: recipient, event-scoped bingo/raffle,
--              and guarded one-time non-destructive Salingkusog 2026 backfill.
-- Target Database: Neon Serverless PostgreSQL (public schema)

-- 1. Events Table (single source of truth for active event is event_config.active_event_id)
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  tagline VARCHAR(200),
  theme VARCHAR(20) NOT NULL DEFAULT 'vsu' CHECK (theme IN ('vsu', 'coral', 'rose', 'amber')),
  has_bingo BOOLEAN NOT NULL DEFAULT false,
  has_raffle BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed archived Salingkusog 2026 event (all pre-existing photos encapsulate here)
INSERT INTO public.events (slug, name, tagline, theme, has_bingo, has_raffle)
VALUES ('salingkusog-2026', 'Salingkusog 2026', 'Intramurals 2026 Campus Memories', 'coral', true, false)
ON CONFLICT (slug) DO NOTHING;

-- 2. Extend public.event_config with active_event_id pointer and backfill sentinel
ALTER TABLE public.event_config
ADD COLUMN IF NOT EXISTS active_event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.event_config
ADD COLUMN IF NOT EXISTS salingkusog_backfilled BOOLEAN NOT NULL DEFAULT false;

-- 3. Extend public.posts for event encapsulation and text-only sticky notes (non-destructive)
ALTER TABLE public.posts
ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.posts
ADD COLUMN IF NOT EXISTS post_type VARCHAR(20) NOT NULL DEFAULT 'photo';

ALTER TABLE public.posts
ADD COLUMN IF NOT EXISTS note_color VARCHAR(20);

ALTER TABLE public.posts
ADD COLUMN IF NOT EXISTS note_recipient VARCHAR(60);

ALTER TABLE public.posts
ALTER COLUMN image_url DROP NOT NULL;

ALTER TABLE public.posts
DROP CONSTRAINT IF EXISTS chk_posts_post_type;

ALTER TABLE public.posts
ADD CONSTRAINT chk_posts_post_type
CHECK (post_type IN ('photo', 'note'));

ALTER TABLE public.posts
DROP CONSTRAINT IF EXISTS chk_posts_note_color;

ALTER TABLE public.posts
ADD CONSTRAINT chk_posts_note_color
CHECK (note_color IS NULL OR note_color IN ('butter', 'sage', 'blush', 'cream', 'sky'));

ALTER TABLE public.posts
DROP CONSTRAINT IF EXISTS chk_posts_content_required;

ALTER TABLE public.posts
ADD CONSTRAINT chk_posts_content_required
CHECK (
  (post_type = 'photo' AND image_url IS NOT NULL AND TRIM(image_url) != '')
  OR
  (post_type = 'note' AND caption IS NOT NULL AND TRIM(caption) != '')
);

CREATE INDEX IF NOT EXISTS idx_posts_event_id ON public.posts(event_id);
CREATE INDEX IF NOT EXISTS idx_posts_event_status_created ON public.posts(event_id, status, created_at DESC, id DESC);

-- 4. Scope public.bingo_tasks by event_id so future events never overwrite Salingkusog 2026 tasks
ALTER TABLE public.bingo_tasks
ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE CASCADE;

ALTER TABLE public.bingo_tasks
DROP CONSTRAINT IF EXISTS bingo_tasks_slot_index_key;

ALTER TABLE public.bingo_tasks
DROP CONSTRAINT IF EXISTS uq_bingo_tasks_event_slot;

ALTER TABLE public.bingo_tasks
ADD CONSTRAINT uq_bingo_tasks_event_slot
UNIQUE (event_id, slot_index);

-- 5. Scope public.raffle_entries by event_id so students can participate in future events
ALTER TABLE public.raffle_entries
ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.raffle_entries
DROP CONSTRAINT IF EXISTS uq_raffle_entries_user_line;

ALTER TABLE public.raffle_entries
DROP CONSTRAINT IF EXISTS uq_raffle_entries_event_user_line;

ALTER TABLE public.raffle_entries
ADD CONSTRAINT uq_raffle_entries_event_user_line
UNIQUE (event_id, user_id, line_type, line_index);

-- 6. Guarded one-time backfill (runs only once; future Campus Board posts with event_id IS NULL stay NULL)
DO $$
DECLARE
  v_sk_id UUID;
  v_done BOOLEAN;
BEGIN
  SELECT id INTO v_sk_id
  FROM public.events
  WHERE slug = 'salingkusog-2026'
  LIMIT 1;

  SELECT salingkusog_backfilled INTO v_done
  FROM public.event_config
  WHERE key = 'active_event'
  LIMIT 1;

  IF v_sk_id IS NOT NULL AND NOT COALESCE(v_done, false) THEN
    UPDATE public.posts
    SET event_id = v_sk_id
    WHERE event_id IS NULL;

    UPDATE public.bingo_tasks
    SET event_id = v_sk_id
    WHERE event_id IS NULL;

    UPDATE public.raffle_entries
    SET event_id = v_sk_id
    WHERE event_id IS NULL;

    UPDATE public.event_config
    SET
      salingkusog_backfilled = true,
      active_event_id = NULL,
      is_event_active = false,
      is_raffle_active = false,
      updated_at = now()
    WHERE key = 'active_event';
  END IF;
END $$;
