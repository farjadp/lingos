import Link from "next/link";

const LINKS = [
  { href: "/decks", label: "دسته‌ها", about: "کارت‌هایت، ساختن و حذف کردنشان" },
  { href: "/errors", label: "دفتر خطاها", about: "خطاهایی که تکرار می‌شوند" },
  { href: "/insights", label: "پیشرفت", about: "پاسخ مستقل در موقعیت تازه" },
  { href: "/settings", label: "تنظیمات و داده", about: "پشتیبان، کلید دسترسی، پاک کردن" },
];

export default function More() {
  return (
    <>
      <h1>بیشتر</h1>
      <ul className="card list section-sm">
        {LINKS.map((l) => (
          <li key={l.href}><Link href={l.href}><b>{l.label}</b></Link><div className="muted small">{l.about}</div></li>
        ))}
      </ul>
    </>
  );
}
