export type EventTheme = "vsu" | "coral" | "rose" | "amber";
export type NoteColor = "butter" | "sage" | "blush" | "cream" | "sky";
export type PostType = "photo" | "note";

export interface EventRecord {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  theme: EventTheme;
  hasBingo: boolean;
  hasRaffle: boolean;
  postCount?: number;
}

export interface EventThemeTokens {
  label: string;
  accent: string;
  accentDark: string;
  accentSoft: string;
  accentBorder: string;
  gold: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  tapeClass: string;
}

export const EVENT_THEMES: Record<EventTheme, EventThemeTokens> = {
  vsu: {
    label: "VSU Forest",
    accent: "#2d5a3d",
    accentDark: "#1f452d",
    accentSoft: "#eaf4ec",
    accentBorder: "#c4dcc9",
    gold: "#b47b19",
    badgeBg: "#eaf4ec",
    badgeText: "#1f452d",
    badgeBorder: "#c4dcc9",
    tapeClass: "washi-tape-sage",
  },
  coral: {
    label: "Coral Spirit",
    accent: "#ff5e4d",
    accentDark: "#b4281e",
    accentSoft: "#fdf5f2",
    accentBorder: "#ffdad5",
    gold: "#8e4e14",
    badgeBg: "#fdf5f2",
    badgeText: "#b4281e",
    badgeBorder: "#ffdad5",
    tapeClass: "washi-tape-coral",
  },
  rose: {
    label: "Rosewood",
    accent: "#b83b5e",
    accentDark: "#8f2744",
    accentSoft: "#fcf0f4",
    accentBorder: "#f2cbd6",
    gold: "#8e4e14",
    badgeBg: "#fcf0f4",
    badgeText: "#8f2744",
    badgeBorder: "#f2cbd6",
    tapeClass: "washi-tape-coral",
  },
  amber: {
    label: "Golden Hour",
    accent: "#b46914",
    accentDark: "#874d0d",
    accentSoft: "#fdf6e8",
    accentBorder: "#f0d9ad",
    gold: "#2d5a3d",
    badgeBg: "#fdf6e8",
    badgeText: "#874d0d",
    badgeBorder: "#f0d9ad",
    tapeClass: "washi-tape-butter",
  },
};

export const DEFAULT_BOARD = {
  name: "Viscan Wall",
  subtitle: "VSU Campus Anon Board",
  domain: "viscanwall.studio402.de",
  heroBadge: "Open Campus Wall · Anonymous by Default",
  heroTitle: "Say what you couldn't, share what you caught —",
  heroHighlight: "on Viscan Wall",
  heroDescription:
    "Pin a photo Polaroid or leave a warm pastel note for someone on campus. Posts default to Anonymous Viscan; Google Sign-In stays quietly behind the scenes to keep the wall safe.",
  theme: "vsu" as EventTheme,
  emptyTitle: "The wall is quiet for now",
  emptyDescription:
    "Pin the first campus photo or leave an anonymous sticky note for a fellow Viscan.",
};

export interface StickyNoteStyle {
  label: string;
  bg: string;
  border: string;
  swatch: string;
  recipientBg: string;
  recipientText: string;
  tapeClass: string;
}

export const STICKY_NOTE_STYLES: Record<NoteColor, StickyNoteStyle> = {
  butter: {
    label: "Butter",
    bg: "#fef5d4",
    border: "#e9d594",
    swatch: "#f6e092",
    recipientBg: "rgba(135, 77, 13, 0.1)",
    recipientText: "#6f3f09",
    tapeClass: "washi-tape-butter",
  },
  sage: {
    label: "Sage",
    bg: "#e9f2ea",
    border: "#bdd3bf",
    swatch: "#bfd8c2",
    recipientBg: "rgba(31, 69, 45, 0.1)",
    recipientText: "#1f452d",
    tapeClass: "washi-tape-sage",
  },
  blush: {
    label: "Blush",
    bg: "#fce9ec",
    border: "#e8bcc4",
    swatch: "#f4c7cf",
    recipientBg: "rgba(143, 39, 68, 0.09)",
    recipientText: "#7a1f39",
    tapeClass: "washi-tape-coral",
  },
  cream: {
    label: "Cream",
    bg: "#f7f1e7",
    border: "#dfd1be",
    swatch: "#eadfcd",
    recipientBg: "rgba(90, 65, 61, 0.1)",
    recipientText: "#4b3532",
    tapeClass: "washi-tape-butter",
  },
  sky: {
    label: "Sky",
    bg: "#e6f0f7",
    border: "#b8d0e2",
    swatch: "#bed7e9",
    recipientBg: "rgba(30, 68, 99, 0.1)",
    recipientText: "#1c4362",
    tapeClass: "washi-tape-sage",
  },
};

export const EVENT_THEME_KEYS: readonly EventTheme[] = ["vsu", "coral", "rose", "amber"];
export const NOTE_COLOR_KEYS: readonly NoteColor[] = ["butter", "sage", "blush", "cream", "sky"];

export function isValidEventTheme(value: unknown): value is EventTheme {
  return typeof value === "string" && (EVENT_THEME_KEYS as readonly string[]).includes(value);
}

export function isValidNoteColor(value: unknown): value is NoteColor {
  return typeof value === "string" && (NOTE_COLOR_KEYS as readonly string[]).includes(value);
}

export function getEventThemeTokens(theme: string | null | undefined): EventThemeTokens {
  if (isValidEventTheme(theme)) {
    return EVENT_THEMES[theme];
  }
  return EVENT_THEMES.vsu;
}

export function slugifyEventName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function sanitizeNoteRecipient(input: string | null | undefined): string | null {
  if (!input) return null;
  const cleaned = input
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^to\s*:\s*/i, "")
    .trim()
    .slice(0, 60);
  return cleaned.length > 0 ? cleaned : null;
}

export interface PublicPostInput {
  id: string;
  userId?: string | null;
  isAnonymous?: boolean;
  displayName?: string | null;
  collegeDept?: string | null;
  imageUrl?: string | null;
  caption?: string | null;
  postType?: string | null;
  noteColor?: string | null;
  noteRecipient?: string | null;
  isBingoEntry?: boolean;
  taskTitle?: string | null;
  slotIndex?: number | null;
  eventId?: string | null;
  eventSlug?: string | null;
  eventBadgeLabel?: string | null;
  createdAt: string | Date;
}

export interface PublicPostRecord {
  id: string;
  userId: string | null;
  isOwner: boolean;
  displayName: string;
  collegeDept: string | null;
  imageUrl: string | null;
  caption: string | null;
  postType: PostType;
  noteColor: NoteColor | null;
  noteRecipient: string | null;
  isBingoEntry: boolean;
  taskTitle: string | null;
  slotIndex: number | null;
  eventId: string | null;
  eventSlug: string | null;
  eventBadgeLabel: string | null;
  createdAt: string | Date;
}

export function isValidPostContent(post: {
  postType?: string | null;
  imageUrl?: string | null;
  caption?: string | null;
}): boolean {
  if (post.postType === "note") {
    return Boolean(post.caption && post.caption.trim().length > 0);
  }
  return Boolean(post.imageUrl && post.imageUrl.trim().length > 0);
}

/**
 * Strips raw userId from anonymous public posts while preserving server-computed isOwner
 * so browsers cannot correlate anonymous notes with named event photos via DevTools.
 */
export function toPublicPost(
  row: PublicPostInput,
  currentUserId?: string | null
): PublicPostRecord {
  const isAnonymous = Boolean(row.isAnonymous);
  const rawUserId = row.userId ?? null;
  const isOwner = Boolean(currentUserId && rawUserId && rawUserId === currentUserId);
  const postType: PostType = row.postType === "note" ? "note" : "photo";
  const noteColor: NoteColor | null =
    postType === "note"
      ? isValidNoteColor(row.noteColor)
        ? row.noteColor
        : "butter"
      : null;

  return {
    id: row.id,
    userId: isAnonymous ? null : rawUserId,
    isOwner,
    displayName: row.displayName?.trim() || (isAnonymous ? "Anonymous Viscan" : "Student"),
    collegeDept: row.collegeDept ?? null,
    imageUrl: postType === "note" ? null : (row.imageUrl ?? null),
    caption: row.caption ?? null,
    postType,
    noteColor,
    noteRecipient: postType === "note" ? sanitizeNoteRecipient(row.noteRecipient) : null,
    isBingoEntry: Boolean(row.isBingoEntry),
    taskTitle: row.taskTitle ?? null,
    slotIndex: row.slotIndex !== null && row.slotIndex !== undefined ? Number(row.slotIndex) : null,
    eventId: row.eventId ?? null,
    eventSlug: row.eventSlug ?? null,
    eventBadgeLabel: row.eventBadgeLabel ?? null,
    createdAt: row.createdAt,
  };
}
