import { dateLabel, fa, matches, ROWS, type Card as CardRow } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useJob, useStore } from "@/lib/app";
import { addCard, ensureDeck, removeCard, removeDeck } from "@/lib/data";
import { ask } from "@/lib/device";
import { Any, Btn, Card, Extra, Field, Fold, H1, Items, Lead, Notice, Pick, Problem, Row, Rows, Screen, T } from "@/ui";

const EMPTY = { front: "", back: "", example: "", fa: "" };

export default function Decks() {
  const s = useStore();
  const { job, error, run } = useJob();
  const [open, setOpen] = useState("");
  const [name, setName] = useState("");
  const [to, setTo] = useState("");
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(ROWS);
  const [inside, setInside] = useState(ROWS);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const decks = s.all("decks");
  const now = new Date().toISOString();
  const deckId = decks.some((d) => d.id === to) ? to : decks[0]?.id;
  const del = "حذف نشد. دوباره امتحان کن.";
  const cards = s.all("cards");
  const byDeck = new Map<string, CardRow[]>();
  for (const c of cards) byDeck.set(c.deckId, [...(byDeck.get(c.deckId) ?? []), c]);
  const list = (l: CardRow[]) => l.length === 0 ? <T muted>کارتی نیست.</T> : (
    <>
      <Items>{l.slice(0, inside).map((c) => (
        <View key={c.id}>
          <Any bold>{c.front}</Any>
          <Any>{c.back}</Any>
          <Row between>
            <T muted small>{c.fsrs.state === 0 ? "هنوز مرور نشده" : `مرور بعدی: ${dateLabel(c.due)}`}</T>
            <Btn kind="quiet" danger label={`حذف کارت ${c.back}`} onPress={() => run("del", async () => {
              if (await ask("این کارت حذف شود؟", "سابقهٔ مرورش هم حذف می‌شود.", "حذف")) await removeCard(s, c.id);
            }, del)}>حذف</Btn>
          </Row>
        </View>
      ))}</Items>
      {l.length > inside && <Btn kind="ghost" onPress={() => setInside(inside + ROWS)}>{fa(Math.min(ROWS, l.length - inside))} کارت دیگر از {fa(l.length)}</Btn>}
    </>
  );
  return (
    <Screen back>
      <View><H1>دسته‌ها</H1><Lead>کارت‌هایت را بر اساس موقعیت جدا کن و هر دسته را جداگانه مرور کن.</Lead></View>
      <Problem>{error}</Problem>
      <Extra title="دستهٔ تازه">
        <Field label="نام دسته" value={name} onChangeText={setName} placeholder="مثلاً: گزارش مدیریتی" />
        <Btn kind="ghost" disabled={!name.trim() || !!job} onPress={() => run("deck", async () => {
          setTo(await ensureDeck(s, name));
          setName("");
        }, NOT_SAVED)}>ساختن دسته</Btn>
      </Extra>
      {deckId && (
        <Extra title="کارت تازه">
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
        </Extra>
      )}
      {cards.length > ROWS && <Field label="جست‌وجو در همهٔ کارت‌ها" value={q} onChangeText={(v) => { setQ(v); setInside(ROWS); }} autoCapitalize="none" autoCorrect={false} />}
      {q.trim() ? <Card>{list(cards.filter((c) => matches(q, c.front, c.back, c.fa, c.example)))}</Card> : (
        <Rows total={decks.length} shown={rows} onMore={() => setRows(rows + ROWS)}>
          {decks.slice(0, rows).map((d) => {
            const mine = byDeck.get(d.id) ?? [];
            const due = mine.filter((c) => c.fsrs.state !== 0 && c.due <= now).length;
            const fresh = mine.filter((c) => c.fsrs.state === 0).length;
            return (
              <Fold key={d.id} title={d.name} note={`${fa(mine.length)} کارت · ${fa(due)} آمادهٔ مرور · ${fa(fresh)} تازه`} open={open === d.id}
                onToggle={() => { setOpen(open === d.id ? "" : d.id); setInside(ROWS); }}>
                <Row>
                  {due + fresh > 0 && <Btn onPress={() => router.navigate(`/review?deck=${d.id}`)}>مرور این دسته</Btn>}
                  <Btn kind="quiet" danger onPress={() => run("del", async () => {
                    if (await ask("این دسته حذف شود؟", `${fa(mine.length)} کارت و سابقهٔ مرورشان هم حذف می‌شود.`, "حذف")) await removeDeck(s, d.id);
                  }, del)}>حذف دسته</Btn>
                </Row>
                {list(mine)}
              </Fold>
            );
          })}
        </Rows>
      )}
    </Screen>
  );
}
