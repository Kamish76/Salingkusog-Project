import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Karla, Caveat } from "next/font/google";
import type { ReactNode } from "react";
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

export const metadata: Metadata = {
  title: "Viscan Wall | VSU Campus Anon Board & Events",
  description:
    "Pin campus photos and anonymous warm pastel notes on Viscan Wall. Home to archived Salingkusog 2026 memories and seasonal VSU campus events.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${karla.variable} ${caveat.variable} antialiased`}
    >
      <body className="min-h-[100dvh] flex flex-col font-body bg-[#fcf9f5] text-[#1e1b19] overflow-x-clip w-full selection:bg-[#eaf4ec] selection:text-[#1f452d]">
        {children}
      </body>
    </html>
  );
}
