"use client";

import { BookOpen, Camera, Languages } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/words", Icon: BookOpen, label: "واژه‌نامه" },
  { href: "/translate", Icon: Languages, label: "ترجمه و مخاطب" },
  { href: "/photo", Icon: Camera, label: "عکس" },
];

export default function WordTabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="بخش‌های واژه‌ها">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}><t.Icon size={18} aria-hidden />{t.label}</Link>
      ))}
    </nav>
  );
}
