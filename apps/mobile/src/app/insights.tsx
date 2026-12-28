import { dateLabel, fa, progress, ROWS, stats } from "@lingos/core";
import { useState } from "react";
import { View } from "react-native";
import { Days, Meter, Parts, Ranks } from "@/charts";
import { useStore } from "@/lib/app";
import { Card, Chips, En, Fold, H1, H2, Label, Lead, Quote, Row, Rows, Screen, T, Tag } from "@/ui";

export default function Insights() {
  const s = useStore();
  const [kind, setKind] = useState<"all" | "base" | "transfer">("all");
  const [rows, setRows] = useState(ROWS);
  const [open, setOpen] = useState("");
  const attempts = s.all("attempts").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = attempts.filter((a) => kind === "all" || a.kind === kind);
  const n = progress(attempts, s.all("reviews"));
  const c = stats({ cards: s.all("cards"), reviews: s.all("reviews"), attempts, errors: s.all("errors"), occurrences: s.all("occurrences") });
  return (
    <Screen back>
      <View><H1>پیشرفت</H1><Lead>معیار اصلی این است: در موقعیت تازه، بدون راهنما، چند بار پاسخ کامل دادی؟</Lead></View>
      <Meter label="پاسخ مستقل کامل در موقعیت تازه" n={n.independent} of={n.tests} none="بعد از اولین آزمون موقعیت تازه پر می‌شود." />
      <Meter label="یادآوری کارت‌های قدیمی، ۷ روز گذشته" n={n.remembered} of={n.old} none="بعد از مرور کارت‌های قدیمی پر می‌شود." />
      <Days title="تمرین ۱۴ روز گذشته" unit="مرور و پاسخ" data={c.past} today={13} empty="هنوز تمرینی ثبت نشده. اولین مرور، اولین ستون را می‌سازد." />
      <Days title="مرورهای ۷ روز آینده" unit="کارت" data={c.ahead} today={0} future empty="کارتی برای این هفته نیست. با هر مرور، کارت بعدی اینجا می‌آید." />
      <Parts title="کارت‌های تو" unit="کارت" parts={[
        { label: "تازه", n: c.cards.fresh, tone: 1 }, { label: "در حال یادگیری", n: c.cards.learning, tone: 2 }, { label: "محکم، سه هفته یا بیشتر", n: c.cards.strong, tone: 3 },
      ]} />
      {c.errors.length > 0 && <Ranks title="خطاهایی که بیشتر برمی‌گردند" rows={c.errors.map((e) => ({ key: e.id, label: e.title, n: e.n }))} />}
      <T muted small>این اعداد فقط از پاسخ‌های خودت ساخته شده‌اند و سطح زبان تو را اندازه نمی‌گیرند.</T>
      <H2>تاریخچهٔ پاسخ‌ها</H2>
      {attempts.length === 0 && <Card><T muted>بعد از اولین تمرین، پاسخ اول و بازنویسی‌ات اینجا کنار هم می‌آیند.</T></Card>}
      <Chips label="نوع" value={kind} onChange={(v) => { setKind(v); setRows(ROWS); }} options={[
        { v: "all", t: "همه", n: attempts.length },
        { v: "base", t: "تمرین", n: attempts.filter((a) => a.kind === "base").length },
        { v: "transfer", t: "موقعیت تازه", n: attempts.filter((a) => a.kind === "transfer").length },
      ]} />
      <Rows total={list.length} shown={rows} onMore={() => setRows(rows + ROWS)}>
      {list.slice(0, rows).map((a) => (
        <Fold key={a.id} title={a.questionText ?? s.get("exercises", a.exerciseId)?.question ?? "…"}
          note={`${dateLabel(a.createdAt)} · ${a.kind === "transfer" ? "موقعیت تازه" : "تمرین"}`}
          tag={a.transferScore !== undefined ? `${fa(a.transferScore)} از ۲` : undefined} tone={a.transferScore === 2 ? "ok" : "red"}
          open={open === a.id} onToggle={() => setOpen(open === a.id ? "" : a.id)}>
          <Row>
            {a.usedHint && <Tag tone="red">با راهنما</Tag>}
            {a.usedAi && <Tag>بازخورد گرفته شد</Tag>}
            {a.usedSample && <Tag>نمونه دیده شد</Tag>}
          </Row>
          <En bold>{a.questionText ?? s.get("exercises", a.exerciseId)?.question ?? "…"}</En>
          <Label>پاسخ اول</Label><Quote><En>{a.firstAnswer || "—"}</En></Quote>
          {a.rewrite && <><Label>بازنویسی</Label><Quote><En>{a.rewrite}</En></Quote></>}
          {a.focusPoint && <T small>نکتهٔ تغییر: {a.focusPoint}</T>}
          {a.scoreReason && <T muted small>دلیل امتیاز: {a.scoreReason}</T>}
        </Fold>
      ))}
      </Rows>
    </Screen>
  );
}
