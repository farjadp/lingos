import { FREQUENCY_FA, sameSpelling, searchWords, wordCard, type Published } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useApp, useContent, useJob } from "@/lib/app";
import { saveToDeck } from "@/lib/data";
import { speak } from "@/lib/device";
import { Btn, Card, En, Field, H1, H2, Items, Mix, Problem, Quote, Row, Screen, Speak, T, Tag } from "@/ui";

function Spelling({ word }: { word: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<"" | "right" | "wrong">("");
  if (!open) return <Btn kind="quiet" onPress={() => { setOpen(true); speak(word); }}>املایش را تمرین کن</Btn>;
  return (
    <View style={{ alignSelf: "stretch" }}>
      <Field label="آنچه شنیدی" en autoCapitalize="none" autoComplete="off" spellCheck={false} value={text} onChangeText={(v) => { setText(v); setResult(""); }} />
      <Row>
        <Btn kind="ghost" disabled={!text.trim()} onPress={() => setResult(sameSpelling(text, word) ? "right" : "wrong")}>بررسی</Btn>
        <Speak text={word} rate={0.75}>دوباره بشنو</Speak>
      </Row>
      {result === "right" && <T alert>درست نوشتی.</T>}
      {result === "wrong" && <T alert>این‌طور نوشته می‌شود: <Mix>{word}</Mix></T>}
    </View>
  );
}

function Word({ w, open }: { w: Published<"word">; open: (q: string) => void }) {
  const { store } = useApp();
  const [msg, setMsg] = useState("");
  const { job, error, run } = useJob();
  return (
    <Card>
      <Row between>
        <En bold style={{ fontSize: 22, lineHeight: 32 }}>{w.headword}</En>
        <Row>
          <Speak text={w.headword} />
          <Speak text={[...w.headword.replace(/[^a-z]/gi, "")].join(", ")} rate={0.7}>هجی</Speak>
        </Row>
      </Row>
      {w.ipa && <En muted small>{w.ipa}</En>}
      <Row style={{ marginVertical: 8 }}><Tag><Mix>{w.pos}</Mix></Tag><Tag>{FREQUENCY_FA[w.frequency]}</Tag></Row>
      {w.frequencyNote && <T muted small>{w.frequencyNote}</T>}
      <T bold>{w.fa.join("، ")}</T>
      <En muted>{w.definition}</En>
      <Quote><En>{w.example}</En><T muted small>{w.exampleFa}</T></Quote>
      {w.synonyms.length > 0 && (
        <>
          <H2>فرقش با کلمه‌های نزدیک</H2>
          <Items>{w.synonyms.map((s) => (
            <View key={s.word}>
              <Row><Btn kind="quiet" onPress={() => open(s.word)}><Mix>{s.word}</Mix></Btn><T muted>{s.fa}</T></Row>
              <T>{s.difference}</T>
            </View>
          ))}</Items>
        </>
      )}
      {w.related.length > 0 && <T muted small>مرتبط: {w.related.map((r, i) => <T muted small key={r.word}>{i > 0 ? "، " : ""}<Mix>{r.word}</Mix> ({r.fa})</T>)}</T>}
      <Row style={{ marginTop: 8 }}>
        <Btn kind="ghost" disabled={!!job} onPress={() => run("save", async () => setMsg(await saveToDeck(store, "واژه‌ها", { ...wordCard(w), source: "word", sourceId: w.id })), NOT_SAVED)}>افزودن به مرور</Btn>
        <Spelling word={w.headword} />
      </Row>
      {msg !== "" && <T small alert>{msg}</T>}
      <Problem>{error}</Problem>
    </Card>
  );
}

export default function Words() {
  const { word } = useContent();
  const [q, setQ] = useState("");
  const found = q.trim() ? searchWords(word, q) : word;
  return (
    <Screen>
      <View>
        <H1>واژه‌نامه</H1>
        <Row>
          <Btn kind="ghost" onPress={() => router.push("/translate")}>چطور بگویم؟</Btn>
          <Btn kind="ghost" onPress={() => router.push("/photo")}>از روی عکس</Btn>
        </Row>
      </View>
      <Field label="فارسی یا انگلیسی" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} placeholder="مثلاً: عملی یا viable" />
      {q.trim() !== "" && found.length === 0 && (
        <Card>
          <T style={{ marginBottom: 8 }}>این کلمه هنوز در واژه‌نامه نیست.</T>
          <Btn kind="ghost" onPress={() => router.push({ pathname: "/translate", params: { text: q.trim() } })}>در ترجمه ببین</Btn>
        </Card>
      )}
      {q.trim() ? found.slice(0, 10).map((w) => <Word key={w.id} w={w} open={setQ} />) : (
        <Card><Items>{found.map((w) => (
          <Row between key={w.id}>
            <Btn kind="quiet" onPress={() => setQ(w.headword)}><Mix>{w.headword}</Mix></Btn>
            <T muted style={{ flexShrink: 1 }}>{w.fa.join("، ")}</T>
          </Row>
        ))}</Items></Card>
      )}
    </Screen>
  );
}
