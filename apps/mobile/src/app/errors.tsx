import { dateLabel, fa, matches, ROWS, type ErrorOccurrence } from "@lingos/core";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useJob, useStore } from "@/lib/app";
import { logError, removeError, saveToDeck } from "@/lib/data";
import { ask } from "@/lib/device";
import { Btn, Card, Chips, En, Extra, Field, Fold, H1, Items, Label, Lead, Notice, Problem, Quote, Row, Rows, Screen, T } from "@/ui";

const EMPTY = { title: "", reason: "", original: "", corrected: "" };

export default function Errors() {
  const s = useStore();
  const { job, error, run } = useJob();
  const [f, setF] = useState(EMPTY);
  const [edit, setEdit] = useState({ id: "", text: "" });
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [by, setBy] = useState<"often" | "new">("often");
  const [rows, setRows] = useState(ROWS);
  const [open, setOpen] = useState("");
  const [full, setFull] = useState("");
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const occ = new Map<string, ErrorOccurrence[]>();
  for (const o of s.all("occurrences").sort((a, b) => b.createdAt.localeCompare(a.createdAt))) occ.set(o.errorId, [...(occ.get(o.errorId) ?? []), o]);
  const all = s.all("errors").map((e) => ({ e, items: occ.get(e.id) ?? [] }));
  const list = all.filter(({ e, items }) => matches(q, e.title, e.reason, ...items.flatMap((o) => [o.original, o.corrected])))
    .sort((a, b) => by === "often" ? b.items.length - a.items.length
      : (b.items[0]?.createdAt ?? b.e.createdAt).localeCompare(a.items[0]?.createdAt ?? a.e.createdAt));
  return (
    <Screen back footer={(msg || error) ? (
      <>
        {msg !== "" && <Notice ok>{msg}</Notice>}
        <Problem>{error}</Problem>
      </>
    ) : undefined}>
      <View><H1>دفتر خطاها</H1><Lead>خطاهایی که تکرار می‌شوند، با نمونه‌های قبلی کنار هم. از هر نمونه می‌توانی کارت مرور بسازی.</Lead></View>
      <Extra title="ثبت یک خطا">
        <Field label="نام خطا" value={f.title} onChangeText={set("title")} placeholder="مثلاً: حذف a/the" />
        <Field label="چرا اشتباه است؟ (اختیاری)" value={f.reason} onChangeText={set("reason")} />
        <Field label="جملهٔ اصلی" en value={f.original} onChangeText={set("original")} placeholder="We need more one week." />
        <Field label="صورت درست" en value={f.corrected} onChangeText={set("corrected")} placeholder="We need one more week." />
        <Btn disabled={!f.title.trim() || !f.original.trim() || !f.corrected.trim() || !!job} onPress={() => run("add", async () => {
          await logError(s, f);
          setF(EMPTY);
        }, NOT_SAVED)}>ثبت خطا</Btn>
      </Extra>
      {all.length > 5 && (
        <>
          <Field label="جست‌وجو در خطاها" value={q} onChangeText={(v) => { setQ(v); setRows(ROWS); }} autoCapitalize="none" autoCorrect={false} />
          <Chips label="ترتیب" value={by} onChange={setBy} options={[{ v: "often", t: "پرتکرارترین" }, { v: "new", t: "تازه‌ترین" }]} />
        </>
      )}
      {q.trim() !== "" && list.length === 0 && <Card><T muted>چیزی پیدا نشد.</T></Card>}
      {all.length === 0 && <Card><T muted>هنوز خطایی ثبت نکرده‌ای. در پایان هر تمرین می‌توانی خطای تکراری‌ات را نام بگذاری، یا از فرم بالا دستی اضافه کنی.</T></Card>}
      <Rows total={list.length} shown={rows} onMore={() => setRows(rows + ROWS)}>
      {list.slice(0, rows).map(({ e, items }) => (
        <Fold key={e.id} title={e.title} note={items[0]?.corrected} tag={`${fa(items.length)} بار`} tone={items.length > 1 ? "red" : undefined}
          open={open === e.id} onToggle={() => setOpen(open === e.id ? "" : e.id)}>
          {e.reason !== "" && <T muted>{e.reason}</T>}
          <Items>{items.slice(0, full === e.id ? undefined : 3).map((o) => (
            <View key={o.id}>
              <Label>{dateLabel(o.createdAt)}</Label>
              <Quote><En>{o.original}</En></Quote>
              {edit.id === o.id ? <Field label="صورت اصلاح‌شده" en tall value={edit.text} onChangeText={(text) => setEdit({ id: o.id, text })} /> : <Quote><En bold>{o.corrected}</En></Quote>}
              <Row>
                <Btn kind="quiet" onPress={() => run("card", async () => setMsg(await saveToDeck(s, "خطاهای من", {
                  front: o.original, back: o.corrected, fa: e.reason ? `${e.title}: ${e.reason}` : e.title, source: "error", sourceId: o.id,
                })), NOT_SAVED)}>دوباره تمرین کن</Btn>
                {edit.id === o.id
                  ? <Btn kind="quiet" onPress={() => run("edit", async () => {
                      if (edit.text.trim()) await s.mutate((tx) => tx.put("occurrences", { ...o, corrected: edit.text.trim() }));
                      setEdit({ id: "", text: "" });
                    }, NOT_SAVED)}>ذخیرهٔ اصلاح</Btn>
                  : <Btn kind="quiet" onPress={() => setEdit({ id: o.id, text: o.corrected })}>ویرایش</Btn>}
                <Btn kind="quiet" danger onPress={() => run("del", async () => {
                  if (await ask("این نمونه حذف شود؟", "خود خطا می‌ماند.", "حذف")) await s.mutate((tx) => tx.del("occurrences", o.id));
                }, "حذف نشد. دوباره امتحان کن.")}>حذف نمونه</Btn>
              </Row>
            </View>
          ))}</Items>
          <Row>
            {items.length > 3 && full !== e.id && <Btn kind="ghost" onPress={() => setFull(e.id)}>همهٔ {fa(items.length)} نمونه</Btn>}
            <Btn kind="quiet" danger onPress={() => run("del", async () => {
              if (await ask("این خطا حذف شود؟", `${fa(items.length)} نمونه‌اش هم حذف می‌شود.`, "حذف")) await removeError(s, e.id);
            }, "حذف نشد. دوباره امتحان کن.")}>حذف این خطا</Btn>
          </Row>
        </Fold>
      ))}
      </Rows>
    </Screen>
  );
}
