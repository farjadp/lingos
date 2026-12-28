import { CONTEXTS } from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { NOT_SAVED, useApp, useJob } from "@/lib/app";
import { capture, keepDraft } from "@/lib/data";
import { Btn, Card, Extra, Field, H1, H2, Lead, Notice, Pick, Problem, Row, Screen, T } from "@/ui";
import { View } from "react-native";

export default function Capture() {
  const { store } = useApp();
  const { job, error, run } = useJob();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // Only a draft can be opened. A situation with an exercise is not written over.
  const [draft] = useState(() => (id && !store.all("exercises").some((e) => e.situationId === id) ? store.get("situations", id) : undefined));
  const [kept, setKept] = useState(false);
  const [f, setF] = useState({ text: draft?.text ?? "", context: draft?.context ?? CONTEXTS[0], goal: draft?.goal ?? "", question: "", sample: "", transfer: "" });
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const can = !!(f.text.trim() && f.goal.trim() && f.question.trim());
  if (kept)
    return (
      <Screen back>
        <Card>
          <H1>نگه داشتم</H1>
          <T muted style={{ marginBottom: 16 }}>هر وقت فرصت داشتی، از «تمرین» کاملش کن تا به تمرین تبدیل شود.</T>
          <Row><Btn onPress={() => router.navigate("/")}>بازگشت به امروز</Btn></Row>
        </Card>
      </Screen>
    );
  // The main button follows the learner: one sentence can be kept, a full one can be practised.
  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        {can ? (
          <Btn wide disabled={!!job} onPress={() => run("save", async () => {
            const ex = await capture(store, f, draft?.id);
            router.replace(`/run?id=${ex}`);
          }, NOT_SAVED)}>ذخیره و شروع تمرین</Btn>
        ) : (
          <Btn wide disabled={!f.text.trim() || !!job} onPress={() => run("save", async () => {
            await keepDraft(store, f, draft?.id);
            setKept(true);
          }, NOT_SAVED)}>فعلاً همین را نگه دار</Btn>
        )}
      </>
    }>
      <View><H1>{draft ? "کامل کردن موقعیت" : "ثبت یک موقعیت"}</H1><Lead>یک جمله کافی است. بقیه را می‌توانی همین حالا یا بعداً کامل کنی.</Lead></View>
      <Notice>نام مشتری، شرکت و اطلاعات محرمانه را ننویس. این متن فقط روی همین گوشی ذخیره می‌شود.</Notice>
      <Card>
        <Field label="چه چیزی را نتوانستی بگویی؟" tall value={f.text} onChangeText={set("text")} placeholder="مثلاً: می‌خواستم محترمانه یک هفته مهلت بخواهم." />
        <Pick label="کجا بود؟" value={f.context} options={CONTEXTS.map((c) => ({ v: c, t: c }))} onChange={set("context")} />
      </Card>
      <Card>
        <H2>حالا تمرینش کن</H2>
        <Field label="هدفت چه بود؟" value={f.goal} onChangeText={set("goal")} placeholder="مثلاً: دلیل بیاورم و تاریخ دیگری پیشنهاد کنم." />
        <Field label="طرف مقابل چه پرسید یا گفت؟ (انگلیسی)" en value={f.question} onChangeText={set("question")} placeholder="Can we still launch next week?" />
      </Card>
      <Extra title="پاسخ نمونه و سؤال تازه (اختیاری)">
        <Field label="پاسخ نمونه (اختیاری)" en tall value={f.sample} onChangeText={set("sample")} note="هنگام تمرین پنهان می‌ماند تا خودت بخواهی آن را ببینی." />
        <Field label="سؤال برای موقعیت تازه (اختیاری)" en value={f.transfer} onChangeText={set("transfer")} note="همان مهارت با مسئله‌ای دیگر. بعد از تمرین اصلی باز می‌شود." />
      </Extra>
    </Screen>
  );
}
