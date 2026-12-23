import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { ownOrigin } from "@/server/origin";
import { dict, type Lang } from "@/lib/i18n";
import "./globals.css";

const overpass = localFont({ src: "../fonts/overpass.woff2", variable: "--font", weight: "100 900", display: "swap", adjustFontFallback: "Arial" });

const langOf = async (): Promise<Lang> => ((await headers()).get("x-lang") === "es" ? "es" : "en");

export async function generateMetadata(): Promise<Metadata> {
  const lang = await langOf();
  const t = dict[lang];
  return {
    metadataBase: new URL(ownOrigin()),
    title: t.title, description: t.description, applicationName: "Relevo",
    alternates: { canonical: `/${lang}`, languages: { en: "/en", es: "/es", "x-default": "/" } },
    openGraph: { type: "website", siteName: "Relevo", title: t.title, description: t.description, url: `/${lang}`, locale: lang === "es" ? "es_GT" : "en_US", images: [{ url: `/og-${lang}.png`, width: 1200, height: 630, alt: t.title }] },
    twitter: { card: "summary_large_image" },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff", colorScheme: "light" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  return <html lang={await langOf()} className={overpass.variable}><body>{children}</body></html>;
}
