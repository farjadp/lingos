import { dateLabel, fa, progress } from "@lingos/core";
import { View } from "react-native";
import { useStore } from "@/lib/app";
import { Card, En, H1, H2, Label, Lead, Quote, Row, Screen, T, Tag } from "@/ui";

export default function Insights() {
  const s = useStore();
  const attempts = s.all("attempts").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const n = progress(attempts, s.all("reviews"));
  const stats = [
    [n.tests ? `${fa(n.independent)} از ${fa(n.tests)}` : "بدون داده", "پاسخ مستقل کامل در آزمون‌های موقعیت تازه (نوشتاری)"],
    [fa(n.week), "مرور در ۷ روز گذشته"],
    [n.old ? `${fa(n.remembered)} از ${fa(n.old)}` : "بدون داده", "یادآوری کارت‌های قدیمی در ۷ روز گذشته"],
  ];
  return (
    <Screen back>
      <View><H1>پیشرفت</H1><Lead>معیار اصلی این است: در موقعیت تازه، بدون راهنما، چند بار پاسخ کامل دادی؟</Lead></View>
      <Card>{stats.map(([v, l]) => <View key={l} style={{ marginBottom: 12 }}><T bold style={{ fontSize: 22, lineHeight: 34 }}>{v}</T><T muted small>{l}</T></View>)}</Card>
      <T muted small>این اعداد فقط از پاسخ‌های خودت ساخته شده‌اند و سطح زبان تو را اندازه نمی‌گیرند.</T>
      <H2>تاریخچهٔ پاسخ‌ها</H2>
      {attempts.length === 0 && <Card><T muted>بعد از اولین تمرین، پاسخ اول و بازنویسی‌ات اینجا کنار هم می‌آیند.</T></Card>}
      {attempts.map((a) => (
        <Card key={a.id}>
          <Label>{dateLabel(a.createdAt)}</Label>
          <Row>
            <Tag>{a.kind === "transfer" ? "موقعیت تازه" : "تمرین"}</Tag>
            {a.usedHint && <Tag tone="red">با راهنما</Tag>}
            {a.usedAi && <Tag>بازخورد گرفته شد</Tag>}
            {a.usedSample && <Tag>نمونه دیده شد</Tag>}
            {a.transferScore !== undefined && <Tag tone={a.transferScore === 2 ? "ok" : "red"}>امتیاز {fa(a.transferScore)} از ۲</Tag>}
          </Row>
          <En bold style={{ marginVertical: 8 }}>{a.questionText ?? s.get("exercises", a.exerciseId)?.question ?? "…"}</En>
          <Label>پاسخ اول</Label><Quote><En>{a.firstAnswer || "—"}</En></Quote>
          {a.rewrite && <><Label>بازنویسی</Label><Quote><En>{a.rewrite}</En></Quote></>}
          {a.focusPoint && <T small>نکتهٔ تغییر: {a.focusPoint}</T>}
          {a.scoreReason && <T muted small>دلیل امتیاز: {a.scoreReason}</T>}
        </Card>
      ))}
    </Screen>
  );
}
