import type { MetadataRoute } from "next";
import { config, PAGES } from "@/lib/config";

export const dynamic = "force-static";

/** Empty until the site may be listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  return config.indexable ? PAGES.map((page) => ({ url: `${config.siteUrl}${page}` })) : [];
}
