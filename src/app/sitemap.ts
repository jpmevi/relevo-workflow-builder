import type { MetadataRoute } from "next";
import { ownOrigin } from "@/server/origin";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { en: `${ownOrigin()}/en`, es: `${ownOrigin()}/es` };
  return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
}
