import { router } from "expo-router";
import { View } from "react-native";
import { Btn, Card, H1, Screen, T } from "@/ui";

const LINKS = [
  { href: "/decks", label: "دسته‌ها", about: "کارت‌هایت، ساختن و حذف کردنشان" },
  { href: "/errors", label: "دفتر خطاها", about: "خطاهایی که تکرار می‌شوند" },
  { href: "/insights", label: "پیشرفت", about: "پاسخ مستقل در موقعیت تازه" },
  { href: "/settings", label: "تنظیمات و داده", about: "سرور، پشتیبان، پاک کردن" },
] as const;

export default function More() {
  return (
    <Screen back>
      <H1>بیشتر</H1>
      {LINKS.map((l) => (
        <Card key={l.href}>
          <View style={{ alignItems: "flex-start" }}><Btn kind="quiet" onPress={() => router.push(l.href)}>{l.label}</Btn><T muted small style={{ paddingHorizontal: 8 }}>{l.about}</T></View>
        </Card>
      ))}
    </Screen>
  );
}
