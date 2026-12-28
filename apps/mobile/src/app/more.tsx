import { router } from "expo-router";
import { ChartColumn, Library, Settings, TriangleAlert } from "@/icons";
import { Card, H1, LinkRow, Screen } from "@/ui";

const LINKS = [
  { href: "/decks", Icon: Library, label: "دسته‌ها", about: "کارت‌هایت، ساختن و حذف کردنشان" },
  { href: "/errors", Icon: TriangleAlert, label: "دفتر خطاها", about: "خطاهایی که تکرار می‌شوند" },
  { href: "/insights", Icon: ChartColumn, label: "پیشرفت", about: "نمودار مرورها، کارت‌ها و پاسخ‌های مستقل" },
  { href: "/settings", Icon: Settings, label: "تنظیمات و داده", about: "سرور، پشتیبان، پاک کردن" },
] as const;

export default function More() {
  return (
    <Screen back>
      <H1>بیشتر</H1>
      <Card style={{ padding: 0, overflow: "hidden" }}>{LINKS.map((l) => <LinkRow key={l.href} title={l.label} note={l.about} Icon={l.Icon} onPress={() => router.push(l.href)} />)}</Card>
    </Screen>
  );
}
