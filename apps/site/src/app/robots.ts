import type { MetadataRoute } from "next";
import { config } from "@/lib/config";

export const dynamic = "force-static";

/** Nothing is blocked here: a blocked page's noindex would never be read. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: config.indexable ? `${config.siteUrl}/sitemap.xml` : undefined,
  };
}
