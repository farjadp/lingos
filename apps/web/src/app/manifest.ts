import type { MetadataRoute } from "next";

/** Lets a phone add LingOS to its home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LingOS", short_name: "LingOS", lang: "fa", dir: "rtl",
    start_url: "/", display: "standalone", background_color: "#F6F5F2", theme_color: "#F6F5F2",
    icons: [
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/app-icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
