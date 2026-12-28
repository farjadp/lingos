import type { Metadata } from "next";

export const metadata: Metadata = { title: "این صفحه پیدا نشد · LingOS" };

export default function NotFound() {
  return (
    <main className="wrap missing">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="LingOS" width={132} height={32} />
      <h1>این صفحه پیدا نشد.</h1>
      {/* A plain link: the page may not make requests, and Link would try to. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="btn" href="/">صفحهٔ اول</a>
    </main>
  );
}
