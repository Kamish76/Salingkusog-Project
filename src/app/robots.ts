import type { MetadataRoute } from "next";
import {
  DISALLOWED_CRAWL_PATHS,
  getSiteUrl,
  isIndexingEnabled,
} from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  if (!isIndexingEnabled()) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [...DISALLOWED_CRAWL_PATHS],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
