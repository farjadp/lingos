import { dateLabel, fa } from "@lingos/core";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useJob, useStore } from "@/lib/app";
import { logError, removeError, saveToDeck } from "@/lib/data";
import { ask } from "@/lib/device";
import { Btn, Card, En, Field, H1, H2, Items, Label, Lead, Notice, Problem, Quote, Row, Screen, T, Tag } from "@/ui";

const EMPTY = { title: "", reason: "", original: "", corrected: "" };

export default function Errors() {
  const s = useStore();
  const { job, error, run } = useJob();
  const [f, setF] = useState(EMPTY);
  const [edit, setEdit] = useState({ id: "", text: "" });
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const occ = s.all("occurrences");
  const list = s.all("errors").map((e) => ({ e, items: occ.filter((o) => o.errorId === e.id) })).sort((a, b) => b.items.length - a.items.length);
  return (
    <Screen back>
      <View><H1>دفتر خطاها</H1><Lead>خطاهایی که تکرار می‌شوند، با نمونه‌های قبلی کنار هم. از هر نمونه می‌توانی کارت مرور بسازی.</Lead></View>
      {msg !== "" && <Notice ok>{msg}</Notice>}
      <Problem>{error}</Problem>
      {list.length === 0 && <Card><T muted>هنوز خطایی ثبت نکرده‌ای. در پایان هر تمرین می‌توانی خطای تکراری‌ات را نام بگذاری، یا از فرم پایین دستی اضافه کنی.</T></Card>}
      {list.map(({ e, items }) => (
        <Card key={e.id}>
          <Row between>
            <H2>{e.title}</H2>
            <Row><Tag tone={items.length > 1 ? "red" : undefined}>{fa(items.length)} بار</Tag>
              <Btn kind="quiet" danger onPress={() => run("del", async () => {
                if (await ask("این خطا حذف شود؟", `${fa(items.length)} نمونه‌اش هم حذف می‌شود.`, "حذف")) await removeError(s, e.id);
              }, "حذف نشد. دوباره امتحان کن.")}>حذف</Btn></Row>
          </Row>
          {e.reason !== "" && <T muted>{e.reason}</T>}
          <Items>{items.map((o) => (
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
        </Card>
      ))}
      <Card>
        <H2>افزودن دستی</H2>
        <Field label="نام خطا" value={f.title} onChangeText={set("title")} placeholder="مثلاً: حذف a/the" />
        <Field label="چرا اشتباه است؟ (اختیاری)" value={f.reason} onChangeText={set("reason")} />
        <Field label="جملهٔ اصلی" en value={f.original} onChangeText={set("original")} placeholder="We need more one week." />
        <Field label="صورت درست" en value={f.corrected} onChangeText={set("corrected")} placeholder="We need one more week." />
        <Btn disabled={!f.title.trim() || !f.original.trim() || !f.corrected.trim() || !!job} onPress={() => run("add", async () => {
          await logError(s, f);
          setF(EMPTY);
        }, NOT_SAVED)}>ثبت خطا</Btn>
      </Card>
    </Screen>
  );
}
