export const DEFAULT_SITE_URL = "https://viscanwall.studio402.de";

export const SITE_NAME = "Viscan Wall";

export const SITE_TITLE =
  "Viscan Wall — VSU Freedom Wall, Anon Notes & Campus Events";

export const SITE_DESCRIPTION =
  "For Viscans at Visayas State University (VSU) Baybay — pin campus Polaroids, drop anonymous unsent notes, and relive Salingkusog 2026 & VSU student events.";

export const SITE_KEYWORDS = [
  "Viscan Wall",
  "Viscans",
  "Viscan",
  "VSU",
  "Visayas State University",
  "VSU Baybay",
  "VSU Baybay Leyte",
  "VSU freedom wall",
  "Viscan freedom wall",
  "VSU anon board",
  "VSU confessions",
  "VSU unsent notes",
  "VSU student community",
  "VSU campus life",
  "Salingkusog",
  "Salingkusog 2026",
  "VSU intramurals",
];

export interface PublicSeoRoute {
  path: string;
  changeFrequency: "daily" | "weekly" | "monthly";
  priority: number;
}

export const PUBLIC_SEO_ROUTES: readonly PublicSeoRoute[] = [
  { path: "/", changeFrequency: "daily", priority: 1.0 },
  { path: "/rally-rules", changeFrequency: "weekly", priority: 0.6 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.3 },
  { path: "/terms", changeFrequency: "monthly", priority: 0.3 },
];

export const DISALLOWED_CRAWL_PATHS = ["/dev/", "/gallery", "/api/"] as const;

export function getSiteUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(raw);
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function isIndexingEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.VERCEL_ENV === "production" || env.ALLOW_INDEXING === "true";
}
