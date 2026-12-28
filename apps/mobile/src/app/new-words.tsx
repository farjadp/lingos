import { fa, newWords, wordCard, wordStates } from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApp, useContent, useJob } from "@/lib/app";
import { getKnown, getPerDay, metNewWords, saveToDeck, setKnown } from "@/lib/data";
import { Deal, exitTime, type Way } from "@/motion";
import NextStep from "@/lib/today";
import { Btn, Card, En, H1, Mix, Problem, Quote, Row, Screen, Speak, T, useSettled } from "@/ui";

/** New words, one at a time. The app picks them, the learner only decides. */
export default function NewWords() {
  const { topic, more } = useLocalSearchParams<{ topic?: string; more?: string }>();
  const { store } = useApp();
  const { word } = useContent();
  // The list is fixed at the start, so a saved word does not move the others.
  const [words] = useState(() => {
    const cards = store.all("cards");
    const perDay = getPerDay(store);
    const pick = (extra: number) => newWords(word, wordStates(word, cards, getKnown(store)), cards, { perDay, topic, extra });
    const today = pick(0);
    return more ? pick(Math.max(0, today.added - perDay) + perDay).words.slice(0, perDay) : today.words;
  });
  const [at, setAt] = useState(0);
  const [learned, setLearned] = useState(0);
  const [leaving, setLeaving] = useState<{ id: string; way: Way } | null>(null);
  const { job, error, run } = useJob();
  const settled = useSettled(String(at));
  const w = words[at];

  if (!w)
    return (
      <Screen back>
        <Card>
          <H1>{words.length ? "واژه‌های این نوبت تمام شد" : "الان واژهٔ تازه‌ای نیست"}</H1>
          <T muted style={{ marginBottom: 16 }}>
            {learned > 0 ? `${fa(learned)} واژه به مرور رفت. اولین مرورشان همین امروز است.` : words.length ? "چیزی به مرور اضافه نشد." : "سهم امروز تمام شده یا همه را دیده‌ای."}
          </T>
          <Row>
            {learned > 0 ? <Btn onPress={() => router.navigate("/review")}>مرورشان کن</Btn> : <NextStep after="words" />}
            <Btn kind="ghost" onPress={() => router.navigate("/words")}>واژه‌نامه</Btn>
          </Row>
        </Card>
      </Screen>
    );

  const choose = (what: "learn" | "known" | "later") => settled(() => run("save", async () => {
    setLeaving({ id: w.id, way: what === "later" ? "again" : "good" });
    await exitTime();
    if (what === "learn") {
      await saveToDeck(store, "واژه‌ها", { ...wordCard(w), source: "word", sourceId: w.id });
      setLearned((n) => n + 1);
    }
    if (what === "known") await setKnown(store, w.id, true);
    if (at === words.length - 1) await metNewWords(store);
    setAt(at + 1);
  }, "ذخیره نشد. دوباره امتحان کن.").finally(() => setLeaving(null)));

  return (
    <Screen back title={<T muted small>واژهٔ {fa(at + 1)} از {fa(words.length)}{topic ? ` · ${topic}` : ""}</T>} footer={
      <>
        <Problem>{error}</Problem>
        <Btn wide disabled={!!job} onPress={choose("learn")}>یاد می‌گیرم</Btn>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Btn kind="ghost" disabled={!!job} onPress={choose("known")}>بلدم</Btn></View>
          <View style={{ flex: 1 }}><Btn kind="ghost" disabled={!!job} onPress={choose("later")}>بعداً</Btn></View>
        </View>
      </>
    }>
      <Deal key={w.id} leave={leaving?.id === w.id ? leaving.way : undefined}>
      <Card style={{ paddingVertical: 24, gap: 8 }}>
        <En bold center style={{ fontSize: 32, lineHeight: 44 }}>{w.headword}</En>
        <Row style={{ justifyContent: "center" }}>{w.ipa ? <En muted>{w.ipa}</En> : null}<Speak text={w.headword} /></Row>
        <T bold center style={{ fontSize: 22, lineHeight: 38 }}>{w.fa.join("، ")}</T>
        {w.example !== "" && <Quote><En>{w.example}</En>{w.exampleFa !== "" && <T muted small>{w.exampleFa}</T>}</Quote>}
        {w.synonyms[0] && <T muted small><Mix>{w.synonyms[0].word}</Mix>: {w.synonyms[0].difference}</T>}
      </Card>
      </Deal>
    </Screen>
  );
}
