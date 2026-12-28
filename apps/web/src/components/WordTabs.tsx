"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/words", label: "واژه‌نامه" },
  { href: "/translate", label: "ترجمه و مخاطب" },
  { href: "/photo", label: "عکس" },
];

export default function WordTabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="بخش‌های واژه‌ها">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
}
