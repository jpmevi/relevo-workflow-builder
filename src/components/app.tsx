"use client";
import dynamic from "next/dynamic";
import { LangContext, setLang } from "@/client/store";
import type { Lang } from "@/lib/i18n";

/**
 * Rendered on the server and loaded as its own piece. It is not inside Suspense on
 * purpose: React would then send it hidden and show it with a script, and the
 * flow has to be visible before any script runs.
 */
const Shell = dynamic(() => import("./shell"));

export function App({ lang, phone }: { lang: Lang; phone: boolean }) {
  if (typeof window !== "undefined") setLang(lang);
  return <LangContext value={lang}><Shell phone={phone} /></LangContext>;
}
