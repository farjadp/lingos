import { dateLabel, fa } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useJob, useStore } from "@/lib/app";
import { addCard, ensureDeck, removeCard, removeDeck } from "@/lib/data";
import { ask } from "@/lib/device";
import { Any, Btn, Card, Field, H1, H2, Items, Lead, Notice, Pick, Problem, Row, Screen, T } from "@/ui";

const EMPTY = { front: "", back: "", example: "", fa: "" };

export default function Decks() {
  const s = useStore();
  const { job, error, run } = useJob();
  const [open, setOpen] = useState("");
  const [name, setName] = useState("");
  const [to, setTo] = useState("");
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const decks = s.all("decks");
  const now = new Date().toISOString();
  const deckId = decks.some((d) => d.id === to) ? to : decks[0]?.id;
  const del = "حذف نشد. دوباره امتحان کن.";
  return (
    <Screen back>
      <View><H1>دسته‌ها</H1><Lead>کارت‌هایت را بر اساس موقعیت جدا کن و هر دسته را جداگانه مرور کن.</Lead></View>
      <Problem>{error}</Problem>
      {decks.map((d) => {
        const cards = s.all("cards").filter((c) => c.deckId === d.id);
        const due = cards.filter((c) => c.due <= now).length;
        return (
          <Card key={d.id}>
            <H2>{d.name}</H2>
            <T muted small>{fa(cards.length)} کارت · {fa(due)} آمادهٔ مرور</T>
            <Row style={{ marginTop: 8 }}>
              {due > 0 && <Btn onPress={() => router.navigate(`/review?deck=${d.id}`)}>مرور این دسته</Btn>}
              <Btn kind="ghost" onPress={() => setOpen(open === d.id ? "" : d.id)}>{open === d.id ? "بستن کارت‌ها" : "دیدن کارت‌ها"}</Btn>
              <Btn kind="quiet" danger onPress={() => run("del", async () => {
                if (await ask("این دسته حذف شود؟", `${fa(cards.length)} کارت و سابقهٔ مرورشان هم حذف می‌شود.`, "حذف")) await removeDeck(s, d.id);
              }, del)}>حذف دسته</Btn>
            </Row>
            {open === d.id && (cards.length === 0 ? <T muted>این دسته هنوز کارتی ندارد.</T> : (
              <Items>{cards.map((c) => (
                <View key={c.id}>
                  <Any bold>{c.front}</Any>
                  <Any>{c.back}</Any>
                  <Row between>
                    <T muted small>مرور بعدی: {dateLabel(c.due)}</T>
                    <Btn kind="quiet" danger label={`حذف کارت ${c.back}`} onPress={() => run("del", async () => {
                      if (await ask("این کارت حذف شود؟", "سابقهٔ مرورش هم حذف می‌شود.", "حذف")) await removeCard(s, c.id);
                    }, del)}>حذف</Btn>
                  </Row>
                </View>
              ))}</Items>
            ))}
          </Card>
        );
      })}
      <Card>
        <H2>دستهٔ تازه</H2>
        <Field label="نام دسته" value={name} onChangeText={setName} placeholder="مثلاً: گزارش مدیریتی" />
        <Btn kind="ghost" disabled={!name.trim() || !!job} onPress={() => run("deck", async () => {
          setTo(await ensureDeck(s, name));
          setName("");
        }, NOT_SAVED)}>ساختن دسته</Btn>
      </Card>
      {deckId && (
        <Card>
          <H2>کارت تازه</H2>
          <Pick label="دسته" value={deckId} options={decks.map((d) => ({ v: d.id, t: d.name }))} onChange={setTo} />
          <Field label="روی کارت (سؤال یا نشانه)" value={f.front} onChangeText={set("front")} placeholder="محترمانه یک هفته مهلت بخواه" />
          <Field label="پشت کارت (عبارت هدف)" en value={f.back} onChangeText={set("back")} placeholder="Could we push it back a week?" />
          <Field label="مثال (اختیاری)" en value={f.example} onChangeText={set("example")} />
          <Field label="معنی یا یادداشت فارسی (اختیاری)" value={f.fa} onChangeText={set("fa")} />
          {msg !== "" && <Notice ok>{msg}</Notice>}
          <Btn disabled={!f.front.trim() || !f.back.trim() || !!job} onPress={() => run("card", async () => {
            const added = await addCard(s, deckId, { ...f, source: "manual" });
            if (added) setF(EMPTY);
            setMsg(added ? "کارت اضافه شد و آمادهٔ اولین مرور است." : "همین کارت در این دسته هست.");
          }, NOT_SAVED)}>افزودن کارت</Btn>
        </Card>
      )}
    </Screen>
  );
}
