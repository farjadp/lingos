import { dateLabel, fa, previewIntervals, untilLabel, type Grade } from "@lingos/core";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useJob, useStore } from "@/lib/app";
import { recordReview } from "@/lib/data";
import { Any, Btn, C, Card, En, H1, Problem, Row, Screen, T, useSettled } from "@/ui";

export default function Review() {
  const { deck } = useLocalSearchParams<{ deck?: string }>();
  const s = useStore();
  const [shown, setShown] = useState("");
  const [done, setDone] = useState(0);
  const [, tick] = useState(0);
  const { job, error, run } = useJob();
  // Coming back to this tab looks at the clock again and starts a new count.
  useFocusEffect(useCallback(() => {
    setDone(0);
    tick((n) => n + 1);
  }, []));

  const now = new Date().toISOString();
  const deckRow = deck ? s.get("decks", deck) : undefined;
  const all = s.all("cards").filter((c) => !deckRow || c.deckId === deckRow.id).sort((a, b) => a.due.localeCompare(b.due));
  const queue = all.filter((c) => c.due <= now);
  const card = queue[0];
  const next = all.find((c) => c.due > now);
  const id = card ? `${card.id}${card.due}` : "";
  const open = shown === id;
  const settled = useSettled(`${id}${open}`);

  if (!card)
    return (
      <Screen>
        <Card>
          <H1>{done > 0 ? "مرور این نوبت تمام شد" : "الان کارتی برای مرور نیست"}</H1>
          <T muted style={{ marginBottom: 16 }}>
            {done > 0 ? `${fa(done)} کارت را مرور کردی. ` : ""}{next ? `کارت بعدی: ${dateLabel(next.due)}` : "هنوز کارتی نساخته‌ای."}
          </T>
          <Row>
            <Btn onPress={() => router.navigate("/")}>بازگشت به امروز</Btn>
            {deckRow ? <Btn kind="ghost" onPress={() => router.setParams({ deck: undefined })}>همهٔ دسته‌ها</Btn>
              : next && <Btn kind="ghost" onPress={() => tick((n) => n + 1)}>بررسی دوباره</Btn>}
          </Row>
        </Card>
      </Screen>
    );

  const rate = (g: Grade) => run("rate", async () => {
    if (await recordReview(s, card.id, g, card.due)) setDone((n) => n + 1);
  }, "امتیاز ذخیره نشد. دوباره انتخاب کن.");

  return (
    <Screen footer={open ? (
      <>
        <Problem>{error}</Problem>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {previewIntervals(card).map((o) => (
            <Pressable key={o.rating} accessibilityRole="button" disabled={!!job} onPress={settled(() => rate(o.rating))} style={({ pressed }) => ({
              flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "#8B877E",
              backgroundColor: pressed ? C.line : C.white, paddingHorizontal: 2,
            })}>
              <T small bold center>{o.fa}</T>
              <T muted center style={{ fontSize: 13, lineHeight: 20 }}>{untilLabel(o.due)}</T>
            </Pressable>
          ))}
        </View>
      </>
    ) : <Btn wide onPress={settled(() => setShown(id))}>پاسخ را نشان بده</Btn>}>
      <T muted small>{deckRow ? `${deckRow.name} · ` : ""}کارت {fa(done + 1)} از {fa(done + queue.length)}</T>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, overflow: "hidden" }}>
        <View style={{ height: 8, width: `${(done / (done + queue.length)) * 100}%`, backgroundColor: C.ink }} />
      </View>
      <Card style={{ minHeight: 280, justifyContent: "center", paddingVertical: 32 }}>
        <Any bold center style={{ fontSize: 22, lineHeight: 38 }}>{card.front}</Any>
        {open && (
          <View style={{ marginTop: 24, paddingTop: 24, borderTopWidth: 1, borderTopColor: C.line, gap: 8 }}>
            <Any bold center style={{ fontSize: 22, lineHeight: 34 }}>{card.back}</Any>
            {card.fa && <T muted center>{card.fa}</T>}
            {card.example && <En muted small center>{card.example}</En>}
          </View>
        )}
      </Card>
      {!open && <T muted small center>اول از حافظه جواب بده، بعد پاسخ را ببین.</T>}
    </Screen>
  );
}
