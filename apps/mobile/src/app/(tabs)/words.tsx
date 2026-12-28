import {
  fa, FREQUENCY_FA, isMine, newWords, normalize, ROWS, sameSpelling, searchWords, WORD_STATE_FA, WORD_STATES, wordCard, wordStates, wordTopics,
  type Published, type WordState,
} from "@lingos/core";
import { router } from "expo-router";
import { useDeferredValue, useMemo, useState } from "react";
import { View } from "react-native";
import { Camera, Languages, Plus } from "@/icons";
import { NOT_SAVED, useApp, useContent, useJob, useStore } from "@/lib/app";
import { getKnown, getPerDay, removeMyWord, saveToDeck, setKnown } from "@/lib/data";
import { ask, speak } from "@/lib/device";
import { Btn, Card, Chips, En, Field, Fold, H1, H2, Items, Mix, Problem, Quote, Row, Rows, Screen, Speak, T, Tag } from "@/ui";

function Spelling({ word }: { word: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<"" | "right" | "wrong">("");
  if (!open) return <Btn kind="quiet" onPress={() => { setOpen(true); speak(word); }}>املایش را تمرین کن</Btn>;
  return (
    <View style={{ alignSelf: "stretch" }}>
      <Field voice={[]} label="آنچه شنیدی" en autoCapitalize="none" autoComplete="off" spellCheck={false} value={text} onChangeText={(v) => { setText(v); setResult(""); }} />
      <Row>
        <Btn kind="ghost" disabled={!text.trim()} onPress={() => setResult(sameSpelling(text, word) ? "right" : "wrong")}>بررسی</Btn>
        <Speak text={word} rate={0.75}>دوباره بشنو</Speak>
      </Row>
      {result === "right" && <T alert>درست نوشتی.</T>}
      {result === "wrong" && <T alert>این‌طور نوشته می‌شود: <Mix>{word}</Mix></T>}
    </View>
  );
}

function Word({ w, state, open }: { w: Published<"word">; state: WordState; open: (q: string) => void }) {
  const { store } = useApp();
  const [msg, setMsg] = useState("");
  const { job, error, run } = useJob();
  return (
    <View>
      <Row between>
        <En bold style={{ fontSize: 22, lineHeight: 32 }}>{w.headword}</En>
        <Row>
          <Speak text={w.headword} />
          <Speak text={[...w.headword.replace(/[^a-z]/gi, "")].join(", ")} rate={0.7}>هجی</Speak>
        </Row>
      </Row>
      {w.ipa && <En muted small>{w.ipa}</En>}
      {!isMine(w) && <Row style={{ marginVertical: 8 }}><Tag><Mix>{w.pos}</Mix></Tag><Tag>{FREQUENCY_FA[w.frequency]}</Tag></Row>}
      {w.frequencyNote && <T muted small>{w.frequencyNote}</T>}
      <T bold>{w.fa.join("، ")}</T>
      {w.definition !== "" && <En muted>{w.definition}</En>}
      {w.example !== "" && <Quote><En>{w.example}</En>{w.exampleFa !== "" && <T muted small>{w.exampleFa}</T>}</Quote>}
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
        {state !== "learning" && <Btn kind="ghost" disabled={!!job} onPress={() => run("save", async () => setMsg(await saveToDeck(store, "واژه‌ها", { ...wordCard(w), source: "word", sourceId: w.id })), NOT_SAVED)}>افزودن به مرور</Btn>}
        {state === "new" && <Btn kind="quiet" disabled={!!job} onPress={() => run("known", async () => { await setKnown(store, w.id, true); }, NOT_SAVED)}>بلدم</Btn>}
        {state === "learning" && msg === "" && <T muted small>در مرور تو هست.</T>}
        <Spelling word={w.headword} />
      </Row>
      {isMine(w) && (
        <Row>
          <Btn kind="quiet" onPress={() => router.push({ pathname: "/add-word", params: { id: w.id } })}>ویرایش</Btn>
          <Btn kind="quiet" danger disabled={!!job} onPress={() => run("del", async () => {
            if (await ask(`«${w.headword}» حذف شود؟`, "کارت و سابقهٔ مرورش هم حذف می‌شود.", "حذف")) await removeMyWord(store, w.id);
          }, "حذف نشد. دوباره امتحان کن.")}>حذف</Btn>
        </Row>
      )}
      {msg !== "" && <T small alert>{msg}</T>}
      <Problem>{error}</Problem>
    </View>
  );
}

export default function Words() {
  const { word } = useContent();
  const s = useStore();
  const [text, setText] = useState("");
  const [state, setState] = useState<"all" | WordState>("all");
  const [topic, setTopic] = useState("");
  const [shown, setShown] = useState(ROWS);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDeferredValue(text).trim();
  const cards = s.all("cards");
  const states = wordStates(word, cards, getKnown(s));
  const topics = useMemo(() => wordTopics(word), [word]);
  const sorted = useMemo(() => [...word].sort((a, b) => a.headword.localeCompare(b.headword, "en")), [word]);
  const found = useMemo(() => (q ? searchWords(word, q) : null), [word, q]);
  const about = topics.includes(topic) ? topic : "";
  const inTopic = sorted.filter((w) => !about || w.topic === about);
  // Search looks everywhere. The filters are for looking around without a word in mind.
  const list = found ?? inTopic.filter((w) => state === "all" || states.get(w.id) === state);
  const perDay = getPerDay(s);
  const fresh = newWords(word, states, cards, { perDay, topic: about });
  const exact = q && list[0] && [list[0].headword, ...list[0].fa].some((k) => normalize(k) === normalize(q)) ? list[0].id : null;
  const opened = openId ?? exact;
  const find = (v: string) => { setText(v); setOpenId(null); setShown(ROWS); };
  const learn = (more?: string) => router.push({ pathname: "/new-words", params: { ...(about ? { topic: about } : {}), ...(more ? { more } : {}) } });

  return (
    <Screen>
      <Row between>
        <H1>واژه‌ها</H1>
        <Btn kind="ghost" Icon={Plus} onPress={() => router.push("/add-word")}>واژهٔ تازه</Btn>
      </Row>
      <Row>
          <Btn kind="quiet" Icon={Languages} onPress={() => router.push("/translate")}>چطور بگویم؟</Btn>
          <Btn kind="quiet" Icon={Camera} onPress={() => router.push("/photo")}>از روی عکس</Btn>
      </Row>
      <Field voice={["fa", "en"]} label="فارسی یا انگلیسی" value={text} onChangeText={find} autoCapitalize="none" autoCorrect={false} placeholder="مثلاً: عملی یا viable" />
      {!q && fresh.left > 0 && (
        <Card>
          <T bold>{fresh.words.length ? `${fa(fresh.words.length)} واژهٔ تازه برای امروز` : "سهم امروز تمام شد"}</T>
          <T muted small style={{ marginBottom: 8 }}>{fa(fresh.left)} واژه{about ? ` از «${about}»` : ""} هنوز تازه است.</T>
          {fresh.words.length ? <Btn onPress={() => learn()}>یاد بگیر</Btn> : <Btn kind="ghost" onPress={() => learn("1")}>{fa(Math.min(perDay, fresh.left))} تای دیگر</Btn>}
        </Card>
      )}
      {!q && <Chips label="وضعیت" value={state} onChange={(v) => { setState(v); setOpenId(null); setShown(ROWS); }}
        options={[{ v: "all" as const, t: "همه", n: inTopic.length }, ...WORD_STATES.map((v) => ({ v, t: WORD_STATE_FA[v], n: inTopic.filter((w) => states.get(w.id) === v).length }))]} />}
      {!q && topics.length > 0 && <Chips label="موضوع" value={about} onChange={(v) => { setTopic(v); setOpenId(null); setShown(ROWS); }}
        options={[{ v: "", t: "همهٔ موضوع‌ها" }, ...topics.map((t) => ({ v: t, t }))]} />}
      {q !== "" && list.length === 0 && (
        <Card>
          <T style={{ marginBottom: 8 }}>این کلمه هنوز در واژه‌نامه نیست.</T>
          <Btn onPress={() => router.push({ pathname: "/add-word", params: { text: q } })}>خودت اضافه‌اش کن</Btn>
          <Btn kind="ghost" onPress={() => router.push({ pathname: "/translate", params: { text: q } })}>در ترجمه ببین</Btn>
        </Card>
      )}
      {q !== "" && list.length > 0 && <T muted small>{fa(list.length)} نتیجه</T>}
      <Rows total={list.length} shown={shown} onMore={() => setShown(shown + ROWS)}>
        {list.slice(0, shown).map((w) => {
          const st = states.get(w.id) ?? "new";
          return (
            <Fold key={w.id} title={w.headword} note={w.fa.join("، ")} tag={st === "new" ? undefined : WORD_STATE_FA[st]} tone={st === "known" ? "ok" : undefined}
              open={opened === w.id} onToggle={() => setOpenId(opened === w.id ? "" : w.id)}>
              <Word w={w} state={st} open={find} />
            </Fold>
          );
        })}
      </Rows>
    </Screen>
  );
}
