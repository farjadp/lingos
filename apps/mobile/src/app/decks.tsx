import { cardLabel, cardSearch, cardTags, dateLabel, fa, matches, mediaLabel, plainText, ROWS, type Card as CardRow } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useJob, useStore } from "@/lib/app";
import { ensureDeck, removeCard, removeDeck } from "@/lib/data";
import { ask } from "@/lib/device";
import { Plus } from "@/icons";
import { Btn, Card, Chips, Extra, Field, Fold, H1, Items, Lead, Problem, Rich, Row, Rows, Screen, T } from "@/ui";

export default function Decks() {
  const s = useStore();
  const { job, error, run } = useJob();
  const [open, setOpen] = useState("");
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(ROWS);
  const [inside, setInside] = useState(ROWS);
  const decks = s.all("decks");
  const now = new Date().toISOString();
  const del = "حذف نشد. دوباره امتحان کن.";
  const cards = s.all("cards");
  const tags = cardTags(cards).slice(0, 8);
  const byDeck = new Map<string, CardRow[]>();
  for (const c of cards) byDeck.set(c.deckId, [...(byDeck.get(c.deckId) ?? []), c]);
  const list = (l: CardRow[]) => l.length === 0 ? <T muted>کارتی نیست.</T> : (
    <>
      <Items>{l.slice(0, inside).map((c) => (
        <View key={c.id}>
          <Rich bold>{c.front || cardLabel(c)}</Rich>
          <Rich>{c.back || mediaLabel(c.media, "back")}</Rich>
          <Row between>
            <T muted small>{c.fsrs.state === 0 ? "هنوز مرور نشده" : `مرور بعدی: ${dateLabel(c.due)}`}{c.tags?.length ? ` · ${c.tags.map((t) => `#${t}`).join(" ")}` : ""}</T>
            <Row>
            <Btn kind="quiet" label={`ویرایش کارت ${plainText(c.back)}`} onPress={() => router.push({ pathname: "/card", params: { id: c.id } })}>ویرایش</Btn>
            <Btn kind="quiet" danger label={`حذف کارت ${plainText(c.back)}`} onPress={() => run("del", async () => {
              if (await ask("این کارت حذف شود؟", "سابقهٔ مرورش هم حذف می‌شود.", "حذف")) await removeCard(s, c.id);
            }, del)}>حذف</Btn>
            </Row>
          </Row>
        </View>
      ))}</Items>
      {l.length > inside && <Btn kind="ghost" onPress={() => setInside(inside + ROWS)}>{fa(Math.min(ROWS, l.length - inside))} کارت دیگر از {fa(l.length)}</Btn>}
    </>
  );
  return (
    <Screen back>
      <View><H1>دسته‌ها</H1><Lead>کارت‌هایت را بر اساس موقعیت جدا کن و هر دسته را جداگانه مرور کن.</Lead></View>
      <Btn Icon={Plus} onPress={() => router.push("/card")}>کارت تازه</Btn>
      <Problem>{error}</Problem>
      <Extra title="دستهٔ تازه">
        <Field label="نام دسته" value={name} onChangeText={setName} placeholder="مثلاً: گزارش مدیریتی" />
        <Btn kind="ghost" disabled={!name.trim() || !!job} onPress={() => run("deck", async () => {
          await ensureDeck(s, name);
          setName("");
        }, NOT_SAVED)}>ساختن دسته</Btn>
      </Extra>
      {(cards.length > ROWS || tags.length > 0) && <Field label="جست‌وجو در همهٔ کارت‌ها" value={q} onChangeText={(v) => { setQ(v); setInside(ROWS); }} autoCapitalize="none" autoCorrect={false} />}
      {tags.length > 0 && <Chips label="برچسب" value={q} onChange={(v) => { setQ(v); setInside(ROWS); }} options={[{ v: "", t: "همه" }, ...tags.map((t) => ({ v: t, t: `#${t}` }))]} />}
      {q.trim() ? <Card>{list(cards.filter((c) => matches(q, ...cardSearch(c))))}</Card> : (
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
                  <Btn kind="ghost" label={`کارت تازه در ${d.name}`} onPress={() => router.push({ pathname: "/card", params: { deck: d.id } })}>کارت تازه</Btn>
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
