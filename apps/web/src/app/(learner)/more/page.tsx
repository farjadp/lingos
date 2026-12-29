import { ChartColumn, Library, Settings, TriangleAlert } from "lucide-react";
import { Link } from "@/lib/nav";

const LINKS = [
  { href: "/decks", Icon: Library, label: "دسته‌ها", about: "کارت‌هایت، ساختن و حذف کردنشان" },
  { href: "/errors", Icon: TriangleAlert, label: "دفتر خطاها", about: "خطاهایی که تکرار می‌شوند" },
  { href: "/insights", Icon: ChartColumn, label: "پیشرفت", about: "نمودار مرورها، کارت‌ها و پاسخ‌های مستقل" },
  { href: "/settings", Icon: Settings, label: "تنظیمات و داده", about: "پشتیبان، کلید دسترسی، پاک کردن" },
];

export default function More() {
  return (
    <>
      <h1>بیشتر</h1>
      <ul className="card folds links section-sm">
        {LINKS.map((l) => (
          <li key={l.href} className="fold"><Link className="fold-head" href={l.href}><span className="badge"><l.Icon size={20} aria-hidden /></span><span className="grow"><b>{l.label}</b><span className="muted small">{l.about}</span></span></Link></li>
        ))}
      </ul>
      <p className="row middle">
        <Link className="link" href="/privacy">حریم خصوصی</Link>
        <Link className="link" href="/support">پشتیبانی</Link>
      </p>
    </>
  );
}
