import { fa, isMine, meanings, myWord, readMyWords, sameWord } from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useContent, useJob, useStore } from "@/lib/app";
import { addMyWords, changeMyWord } from "@/lib/data";
import { Btn, Card, Chips, Field, H1, Lead, Mix, Notice, Problem, Screen, T } from "@/ui";

const EMPTY = { headword: "", fa: "", example: "" };

/** The learner's own words: one with its meaning, or a whole list. */
export default function AddWord() {
  const { id, text = "" } = useLocalSearchParams<{ id?: string; text?: string }>();
  const s = useStore();
  const { word } = useContent();
  const old = id ? word.find((w) => w.id === id && isMine(w)) : undefined;
  const { job, error, run } = useJob();
  const [how, setHow] = useState<"one" | "many">("one");
  const [f, setF] = useState(() =>
    old ? { headword: old.headword, fa: old.fa.join("، "), example: old.example } : /[a-z]/i.test(text) ? { ...EMPTY, headword: text } : { ...EMPTY, fa: text });
  const [many, setMany] = useState("");
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setMsg(""); };
  const twin = f.headword.trim() ? sameWord(word.filter((w) => w.id !== id), f.headword) : undefined;
  const r = readMyWords(many, word);
  const one = how === "one";
  const ready = one ? /[a-z]/i.test(f.headword) && meanings(f.fa).length > 0 && !twin : r.words.length > 0;

  const save = () => run("save", async () => {
    if (old) {
      await changeMyWord(s, old.id, f);
      return router.back();
    }
    await addMyWords(s, one ? [myWord(f)] : r.words);
    setMsg(one ? `«${f.headword.trim()}» اضافه شد. در نوبت واژه‌های تازه، جلوتر از بقیه می‌آید.` : `${fa(r.words.length)} واژه اضافه شد. هر روز فقط سهم همان روز را می‌بینی.`);
    setF(EMPTY);
    setMany("");
  }, NOT_SAVED);

  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        {msg !== "" && <Notice ok>{msg}</Notice>}
        <Btn wide disabled={!ready || !!job} onPress={save}>{old ? "ذخیرهٔ تغییر" : one ? "افزودن واژه" : r.words.length ? `افزودن ${fa(r.words.length)} واژه` : "افزودن"}</Btn>
      </>
    }>
      <View>
        <H1>{old ? "ویرایش واژه" : "واژهٔ تازه"}</H1>
        <Lead>{old ? "کارت مرورش هم با همین متن عوض می‌شود." : "واژه‌ای که سر کار کم آوردی را همین‌جا بنویس. فقط در همین گوشی می‌ماند."}</Lead>
      </View>
      {!old && <Chips label="چند تا؟" value={how} onChange={(v) => { setHow(v); setMsg(""); }} options={[{ v: "one" as const, t: "یک واژه" }, { v: "many" as const, t: "چند واژه با هم" }]} />}
      {one ? (
        <Card>
          <Field label="واژه یا عبارت انگلیسی" en maxLength={80} autoCapitalize="none" autoComplete="off" value={f.headword} onChangeText={set("headword")} />
          {twin && <Problem>{`این واژه از قبل هست: ${twin.fa.join("، ")}`}</Problem>}
          <Field label="معنی فارسی" maxLength={300} value={f.fa} onChangeText={set("fa")} note="چند معنی را با ویرگول جدا کن." />
          <Field label="مثال (اختیاری)" en tall maxLength={500} value={f.example} onChangeText={set("example")} note="جمله‌ای از کار خودت بهتر از مثال آماده یادت می‌ماند." />
        </Card>
      ) : (
        <Card>
          <Field label="هر واژه در یک خط، بعد معنی‌اش" voice={[]} tall value={many} onChangeText={(v) => { setMany(v); setMsg(""); }}
            placeholder="deadline: مهلت" note="مثال انگلیسی را می‌توانی بعد از یک خط تیره بنویسی." />
          {r.words.slice(0, 5).map((w) => <T small key={w.id}><Mix>{w.headword}</Mix>: {w.fa.join("، ")}</T>)}
          {r.words.length > 5 && <T muted small>و {fa(r.words.length - 5)} واژهٔ دیگر</T>}
          {r.errors.length > 0 && <Problem>{r.errors.slice(0, 5).map((e) => `خط ${fa(e.line)}: ${e.message}`).join("\n") + (r.errors.length > 5 ? `\nو ${fa(r.errors.length - 5)} خط دیگر` : "")}</Problem>}
        </Card>
      )}
    </Screen>
  );
}
