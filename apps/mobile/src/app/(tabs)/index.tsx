import { fa, todaySummary } from "@lingos/core";
import { router } from "expo-router";
import { Image, View } from "react-native";
import { useStore } from "@/lib/app";
import { Btn, Card, En, H1, H2, Label, Lead, Row, Screen, T } from "@/ui";

const Stat = ({ n, label }: { n: number; label: string }) => (
  <View style={{ flex: 1, alignItems: "center" }}>
    <T bold style={{ fontSize: 24, lineHeight: 36 }}>{fa(n)}</T>
    <T muted small center>{label}</T>
  </View>
);

export default function Today() {
  const s = useStore();
  const d = todaySummary({
    cards: s.all("cards"), exercises: s.all("exercises"), attempts: s.all("attempts"), reviews: s.all("reviews"),
  });
  return (
    <Screen>
      <Row between>
        <Image source={require("../../../assets/logo.png")} accessibilityLabel="LingOS" style={{ width: 128, height: 31 }} resizeMode="contain" />
        <Btn kind="quiet" onPress={() => router.push("/more")}>بیشتر</Btn>
      </Row>
      <View>
        <H1>{d.returning ? "خوش برگشتی." : "امروز کجا دنبال کلمه گشتی؟"}</H1>
        <Lead>{d.returning ? "امروز با یک پاسخ کوتاه شروع کنیم؟" : "یک موقعیت از جلسهٔ امروزت انتخاب کن و جمله‌اش را تمرین کن."}</Lead>
      </View>
      {d.next ? (
        <Card>
          <Label>{d.next.kind === "transfer" ? "آزمون موقعیت تازه" : "تمرین بعدی"}</Label>
          <En bold style={{ fontSize: 22, lineHeight: 32, marginVertical: 8 }}>{d.next.question}</En>
          <T muted>{d.next.goal}</T>
          <Row style={{ marginTop: 16 }}>
            <Btn onPress={() => router.push(`/run?id=${d.next!.id}`)}>یک پاسخ تمرین کن</Btn>
            <Btn kind="ghost" onPress={() => router.push("/capture")}>ثبت یک موقعیت</Btn>
          </Row>
        </Card>
      ) : (
        <Card>
          <H2>همهٔ تمرین‌ها را جواب داده‌ای</H2>
          <T muted style={{ marginBottom: 16 }}>یک موقعیت تازه از کار خودت ثبت کن تا تمرین بعدی از آن ساخته شود.</T>
          <Btn onPress={() => router.push("/capture")}>ثبت یک موقعیت</Btn>
        </Card>
      )}
      <Card>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Stat n={d.due} label="آمادهٔ مرور" /><Stat n={d.fresh} label="تازه" /><Stat n={d.learning} label="در حال یادگیری" />
        </View>
        <View style={{ marginTop: 16 }}>
          {d.due > 0 ? <Btn kind="ghost" onPress={() => router.push("/review")}>شروع مرور</Btn> : <T muted small center>الان کارتی برای مرور نداری.</T>}
        </View>
      </Card>
      {d.streak > 1 && <T muted small center>{fa(d.streak)} روز پشت سر هم تمرین</T>}
    </Screen>
  );
}
