import { router } from "expo-router";
import { Linking } from "react-native";
import { ChartColumn, Library, Settings, TriangleAlert } from "@/icons";
import { useApp } from "@/lib/app";
import { Btn, Card, H1, LinkRow, Row, Screen } from "@/ui";

const LINKS = [
  { href: "/decks", Icon: Library, label: "دسته‌ها", about: "کارت‌هایت، ساختن و حذف کردنشان" },
  { href: "/errors", Icon: TriangleAlert, label: "دفتر خطاها", about: "خطاهایی که تکرار می‌شوند" },
  { href: "/insights", Icon: ChartColumn, label: "پیشرفت", about: "نمودار مرورها، کارت‌ها و پاسخ‌های مستقل" },
  { href: "/settings", Icon: Settings, label: "تنظیمات و داده", about: "کلید هوش مصنوعی، پشتیبان، پاک کردن" },
] as const;

/** Where the public pages are. Set when a store build is made. Without it, the learner's own server has them. */
const SITE = process.env.EXPO_PUBLIC_SITE_URL?.replace(/\/+$/, "");

export default function More() {
  const { connection } = useApp();
  const site = SITE || connection?.address;
  return (
    <Screen back>
      <H1>بیشتر</H1>
      <Card style={{ padding: 0, overflow: "hidden" }}>{LINKS.map((l) => <LinkRow key={l.href} title={l.label} note={l.about} Icon={l.Icon} onPress={() => router.push(l.href)} />)}</Card>
      {site && (
        <Row>
          <Btn kind="quiet" onPress={() => Linking.openURL(`${site}/privacy`).catch(() => {})}>حریم خصوصی</Btn>
          <Btn kind="quiet" onPress={() => Linking.openURL(`${site}/support`).catch(() => {})}>پشتیبانی</Btn>
        </Row>
      )}
    </Screen>
  );
}
