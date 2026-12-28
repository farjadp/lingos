import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import { font } from "site-font";
import { config } from "@/lib/config";
import "./globals.css";

const title = "LingOS: تمرین انگلیسی برای موقعیت‌های واقعی کار";
const description = "تمرین انگلیسی برای فارسی‌زبان‌ها، از لحظه‌های واقعی کار. اول خودت جواب می‌دهی، بعد نمونه را می‌بینی.";

export const metadata: Metadata = {
  title,
  description,
  robots: config.indexable ? undefined : { index: false },
  // A shared link needs a full address for its picture, so these wait for the domain.
  ...(config.siteUrl && {
    // Full addresses below, because the site may live under a path.
    metadataBase: new URL(config.siteUrl),
    openGraph: {
      title, description, siteName: "LingOS", locale: "fa_IR", type: "website",
      images: [{ url: `${config.siteUrl}/og.png`, width: 1200, height: 630, alt: "جلسه تمام شد. جمله تازه یادت آمد." }],
    },
    twitter: { card: "summary_large_image" },
  }),
};

export const viewport: Viewport = { themeColor: "#F6F5F2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  for (const file of font.preload) preload(file, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="fa" dir="rtl" data-font={font.name}>
      <head>
        {/* The page promises that the visitor's answer goes nowhere. This makes the browser hold it to that. */}
        {process.env.NODE_ENV === "production" && (
          <meta httpEquiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'" />
        )}
        {font.css && <style dangerouslySetInnerHTML={{ __html: font.css }} />}
      </head>
      <body>{children}</body>
    </html>
  );
}
