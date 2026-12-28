import { dayName, fa, NEW_PER_DAY_OPTIONS, STEP_FA, streak } from "@lingos/core";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Image, Pressable, View } from "react-native";
import { BookOpen, Briefcase, Check, Flame, Layers, Plus, type LucideIcon } from "@/icons";
import { Rise } from "@/motion";
import { useStore } from "@/lib/app";
import { setFocus, setPerDay } from "@/lib/data";
import { useToday } from "@/lib/today";
import { Btn, C, Card, Chips, En, Extra, H1, H2, Label, Lead, Row, Screen, T } from "@/ui";

const ICON = { review: Layers, words: BookOpen, practice: Briefcase };

const What = ({ Icon, children }: { Icon: LucideIcon; children: ReactNode }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Icon size={16} color={C.ink} /><T small>{children}</T></View>
);

export default function Today() {
  const s = useStore();
  const day = useToday();
  const { steps, next, exercise, first } = day;
  const week = day.week();
  const busyDays = week.filter((d) => d.minutes > 0);
  const usual = Math.round(busyDays.reduce((n, d) => n + d.minutes, 0) / (busyDays.length || 1));
  const tune = (
    <View style={{ gap: 12 }}>
      <View><Label>هر روز چند واژه و کارت تازه؟</Label>
        <Chips label="هر روز چند واژه و کارت تازه؟" value={String(day.perDay)} options={NEW_PER_DAY_OPTIONS.map((n) => ({ v: String(n), t: fa(n) }))} onChange={(v) => setPerDay(s, Number(v)).catch(() => {})} /></View>
      <View><Label>بیشتر کجا انگلیسی لازم داری؟</Label>
        <Chips label="بیشتر کجا انگلیسی لازم داری؟" value={day.focus} options={[{ v: "", t: "فرقی ندارد" }, ...day.contexts.map((c) => ({ v: c, t: c }))]} onChange={(v) => setFocus(s, v).catch(() => {})} /></View>
    </View>
  );
  const started = steps.some((x) => x.done);
  const days = streak([...s.all("attempts").map((a) => a.createdAt), ...s.all("reviews").map((r) => r.reviewedAt)]);
  return (
    <Screen footer={next
      ? <Btn wide onPress={() => day.go(next.key)}>{started ? "ادامه" : "شروع"}: {STEP_FA[next.key]}</Btn>
      : <Btn wide onPress={() => router.push("/capture")}>ثبت یک موقعیت</Btn>}>
      <Row between>
        <Image source={require("../../../assets/logo.png")} accessibilityLabel="LingOS" style={{ width: 128, height: 31 }} resizeMode="contain" />
        <Btn kind="quiet" onPress={() => router.push("/more")}>بیشتر</Btn>
      </Row>
      <View>
        <H1>{first && next ? "برنامهٔ اولیهٔ تو" : next ? "برنامهٔ امروز" : "کار امروز تمام شد"}</H1>
        <Lead>{first && next
          ? `هفت روز اول را برایت چیدم: روزی حدود ${fa(usual)} دقیقه. از همین قدم اول شروع کن، تنظیمش پایین صفحه است.`
          : next
          ? `${started ? "حدود" : `${fa(steps.length)} قدم، حدود`} ${fa(day.minutes)} دقیقه${started ? " مانده" : ""}. هر جا خواستی توقف کن.`
          : "فردا مرورها دوباره سر وقت خودشان می‌آیند. اگر وقت داری، از کار خودت چیزی ثبت کن."}</Lead>
      </View>
      {steps.length > 0 && (
        <Card style={{ paddingVertical: 0 }}>
          {steps.map((x, i) => {
            const now = x === next;
            const Icon = x.done ? Check : ICON[x.key];
            return (
              <Rise key={x.key} order={i}><Pressable accessibilityRole="button" accessibilityLabel={STEP_FA[x.key]} onPress={() => day.go(x.key)}
                style={{ flexDirection: "row", gap: 12, paddingVertical: 16, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center",
                  borderColor: x.done ? C.ok : now ? C.ink : C.line, backgroundColor: now ? C.ink : C.white }}>
                  <Icon size={20} color={x.done ? C.ok : now ? C.white : C.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <T bold={!x.done} muted={x.done}>{STEP_FA[x.key]}</T>
                  <T muted small>{x.done ? "انجام شد"
                    : `${x.key === "review" ? `${fa(x.left)} کارت · ` : x.key === "words" ? `${fa(x.left)} واژه · ` : ""}${fa(x.minutes)} دقیقه`}</T>
                  {x.key === "practice" && !x.done && exercise && <En bold>{exercise.question}</En>}
                </View>
              </Pressable></Rise>
            );
          })}
        </Card>
      )}
      <Row between>
        <Btn kind="quiet" Icon={Plus} onPress={() => router.push("/add-word")}>واژهٔ تازه</Btn>
        {next ? <Btn kind="quiet" Icon={Plus} onPress={() => router.push("/capture")}>ثبت لحظه‌ای از کار امروز</Btn>
          : <Btn kind="quiet" onPress={() => router.navigate("/practice")}>یک تمرین دیگر</Btn>}
        {days > 1 && <Row><Flame size={18} color={C.muted} /><T muted small>{fa(days)} روز پشت سر هم</T></Row>}
      </Row>
      <H2>هفت روز پیش رو</H2>
      <Card style={{ paddingVertical: 0 }}>
        {week.map((d, i) => (
          <Rise key={d.date} order={i}>
            <View style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <T small bold style={{ width: 72 }}>{i === 0 ? "امروز" : i === 1 ? "فردا" : dayName(d.date)}</T>
              <View style={{ flex: 1 }}>
                <Row style={{ columnGap: 12, rowGap: 0 }}>
                  {d.reviews > 0 && <What Icon={Layers}>{fa(d.reviews)} کارت</What>}
                  {d.words > 0 && <What Icon={BookOpen}>{fa(d.words)} واژه</What>}
                  {d.practice && <What Icon={Briefcase}>{d.practice.test ? "موقعیت تازه" : d.practice.context}</What>}
                  {d.minutes === 0 && <T small>{i === 0 ? "کاری نمانده" : "آزاد. لحظه‌ای از کارت را ثبت کن."}</T>}
                </Row>
                {d.practice && <En muted small>{d.practice.question}</En>}
              </View>
            </View>
          </Rise>
        ))}
      </Card>
      <T muted small>روزهای بعد تخمین است. جواب‌هایت زمان کارت‌ها را جابه‌جا می‌کند.</T>
      {first ? <Card><H2>تنظیم برنامه</H2>{tune}</Card> : <Extra title="تنظیم برنامه">{tune}</Extra>}
    </Screen>
  );
}
