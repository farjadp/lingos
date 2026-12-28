"use client";

import { CONTENT_KINDS } from "@lingos/core";
import { ArrowDownUp, History, LayoutDashboard, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KIND_ICON } from "./icons";
import { KIND_FA } from "./labels";

const LINKS = [
  { href: "/admin", Icon: LayoutDashboard, label: "نمای کلی" },
  ...CONTENT_KINDS.map((k) => ({ href: `/admin/content/${k}`, Icon: KIND_ICON[k], label: KIND_FA[k].many })),
  { href: "/admin/ai", Icon: Sparkles, label: "هوش مصنوعی" },
  { href: "/admin/transfer", Icon: ArrowDownUp, label: "ورود و خروج داده" },
  { href: "/admin/history", Icon: History, label: "تاریخچه" },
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
          <l.Icon size={18} aria-hidden />
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
