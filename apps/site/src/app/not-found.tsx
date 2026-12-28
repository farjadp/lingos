import type { Metadata } from "next";
import { config } from "@/lib/config";

// Next.js adds its own noindex to this page, so the one from the layout is left out.
export const metadata: Metadata = { title: "این صفحه پیدا نشد · LingOS", robots: null };

export default function NotFound() {
  return (
    <main className="wrap missing">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${config.basePath}/logo.svg`} alt="LingOS" width={132} height={32} />
      <h1>این صفحه پیدا نشد.</h1>
      {/* A plain link: the page may not make requests, and Link would try to. */}
      <a className="btn" href={`${config.basePath}/`}>صفحهٔ اول</a>
    </main>
  );
}
