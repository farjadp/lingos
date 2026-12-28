import { CONTEXTS } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { NOT_SAVED, useApp, useJob } from "@/lib/app";
import { capture } from "@/lib/data";
import { Btn, Card, Field, H1, Lead, Notice, Pick, Problem, Screen } from "@/ui";
import { View } from "react-native";

export default function Capture() {
  const { store } = useApp();
  const { job, error, run } = useJob();
  const [f, setF] = useState({ text: "", context: CONTEXTS[0], goal: "", question: "", sample: "", transfer: "" });
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const can = !!(f.text.trim() && f.goal.trim() && f.question.trim());
  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        <Btn wide disabled={!can || !!job} onPress={() => run("save", async () => {
          const id = await capture(store, f);
          router.replace(`/run?id=${id}`);
        }, NOT_SAVED)}>ذخیره و شروع تمرین</Btn>
      </>
    }>
      <View><H1>ثبت یک موقعیت</H1><Lead>همان بخش کوتاهی را بنویس که در آن مکث کردی. یک جمله کافی است.</Lead></View>
      <Notice>نام مشتری، شرکت و اطلاعات محرمانه را ننویس. این متن فقط روی همین گوشی ذخیره می‌شود.</Notice>
      <Card>
        <Field label="چه چیزی را نتوانستی بگویی؟" tall value={f.text} onChangeText={set("text")} placeholder="مثلاً: می‌خواستم محترمانه یک هفته مهلت بخواهم." />
        <Pick label="کجا بود؟" value={f.context} options={CONTEXTS.map((c) => ({ v: c, t: c }))} onChange={set("context")} />
        <Field label="هدفت چه بود؟" value={f.goal} onChangeText={set("goal")} placeholder="مثلاً: دلیل بیاورم و تاریخ دیگری پیشنهاد کنم." />
        <Field label="طرف مقابل چه پرسید یا گفت؟ (انگلیسی)" en value={f.question} onChangeText={set("question")} placeholder="Can we still launch next week?" />
      </Card>
      <Card>
        <Field label="پاسخ نمونه (اختیاری)" en tall value={f.sample} onChangeText={set("sample")} note="هنگام تمرین پنهان می‌ماند تا خودت بخواهی آن را ببینی." />
        <Field label="سؤال برای موقعیت تازه (اختیاری)" en value={f.transfer} onChangeText={set("transfer")} note="همان مهارت با مسئله‌ای دیگر. بعد از تمرین اصلی باز می‌شود." />
      </Card>
    </Screen>
  );
}
