import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Karla, Caveat } from "next/font/google";
import type { ReactNode } from "react";
import {
  getSiteUrl,
  isIndexingEnabled,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_TITLE,
} from "@/lib/seo";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

const karla = Karla({
  variable: "--font-karla",
  subsets: ["latin"],
  display: "swap",
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fcf9f5",
};

const siteUrl = getSiteUrl();
const allowIndex = isIndexingEnabled();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_PH",
    siteName: SITE_NAME,
    url: "/",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: allowIndex
    ? {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          "max-image-preview": "large",
          "max-snippet": -1,
        },
      }
    : {
        index: false,
        follow: false,
      },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: [
    "VSU Freedom Wall",
    "Viscan Freedom Wall",
    "VSU Anon Board",
    "VSU Unsent Notes",
  ],
  url: siteUrl,
  description: SITE_DESCRIPTION,
  inLanguage: "en-PH",
  audience: {
    "@type": "EducationalAudience",
    educationalRole: "student",
    audienceType: "Viscans and Visayas State University (VSU) students",
  },
  about: {
    "@type": "CollegeOrUniversity",
    name: "Visayas State University",
    alternateName: "VSU",
    address: {
      "@type": "PostalAddress",
      addressLocality: "Baybay City",
      addressRegion: "Leyte",
      addressCountry: "PH",
    },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${karla.variable} ${caveat.variable} antialiased`}
    >
      <body className="min-h-[100dvh] flex flex-col font-body bg-[#fcf9f5] text-[#1e1b19] overflow-x-clip w-full selection:bg-[#eaf4ec] selection:text-[#1f452d]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
