"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { startContent } from "@/lib/content";

const NAV: { href: string; label: string; also?: string[] }[] = [
  { href: "/", label: "امروز" },
  { href: "/practice", label: "تمرین", also: ["/capture"] },
  { href: "/review", label: "مرور" },
  { href: "/words", label: "واژه‌ها", also: ["/translate", "/photo"] },
  { href: "/talk", label: "گفت‌وگو" },
  { href: "/more", label: "بیشتر", also: ["/decks", "/errors", "/insights", "/settings"] },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    startContent()
      .then(() => setReady(true))
      .catch(() => setFailed(true));
  }, []);

  const active = (n: (typeof NAV)[number]) =>
    n.href === "/" ? path === "/" : [n.href, ...(n.also ?? [])].some((h) => path.startsWith(h));

  return (
    <>
      <header className="top">
        <div className="top-in">
          <nav className="nav" aria-label="بخش‌های برنامه">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active(n) ? "page" : undefined}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/" className="brand" aria-label="LingOS">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="LingOS" width={128} height={31} />
          </Link>
        </div>
      </header>
      <main className="page">
        {failed ? (
          <div className="card">
            <h1>ذخیره‌سازی مرورگر در دسترس نیست</h1>
            <p>
              LingOS داده‌ها را در همین مرورگر نگه می‌دارد. حالت خصوصی را ببند یا
              مرورگر دیگری را امتحان کن.
            </p>
          </div>
        ) : ready ? (
          children
        ) : null}
      </main>
    </>
  );
}
