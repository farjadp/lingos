"use client";

import { CONTENT_KINDS } from "@lingos/core";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KIND_FA } from "./labels";

const LINKS = [
  { href: "/admin", label: "نمای کلی" },
  ...CONTENT_KINDS.map((k) => ({ href: `/admin/content/${k}`, label: KIND_FA[k].many })),
  { href: "/admin/ai", label: "هوش مصنوعی" },
  { href: "/admin/transfer", label: "ورود و خروج داده" },
  { href: "/admin/history", label: "تاریخچه" },
];

export default function AdminNav() {
  const path = usePathname();
  return (
    <nav className="side" aria-label="بخش‌های ادمین">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={(l.href === "/admin" ? path === l.href : path.startsWith(l.href)) ? "page" : undefined}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
