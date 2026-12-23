import type { MetadataRoute } from "next";
import { ownOrigin } from "@/server/origin";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/f/"] }, sitemap: `${ownOrigin()}/sitemap.xml` };
}
