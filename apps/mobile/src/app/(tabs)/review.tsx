import { cardQueue, dateLabel, fa, isLatin, plainText, previewIntervals, SITTING, spoken, untilLabel, type Card as CardRow, type CardMedia, type Grade } from "@lingos/core";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { useJob, useStore } from "@/lib/app";
import { getPerDay, recordReview } from "@/lib/data";
import { Deal, exitTime, Flip, type Way } from "@/motion";
import NextStep from "@/lib/today";
import { Btn, C, Card, En, H1, Problem, Rich, Row, Screen, SoundBtn, Speak, T, useSettled } from "@/ui";

const FACE = { minHeight: 280, justifyContent: "center", paddingVertical: 32, gap: 8 } as const;

/** One side of a card: its pictures and sounds, its text and, for English, a button to hear it. */
function Side({ card, side, small }: { card: CardRow; side: CardMedia["side"]; small?: boolean }) {
  const s = useStore();
  const text = plainText(card[side]);
  return (
    <>
      {(card.media ?? []).filter((m) => m.side === side).map((m) => {
        const row = s.get("media", m.id);
        if (row && m.kind === "audio") return <Row key={m.id} style={{ justifyContent: "center" }}><SoundBtn data={row.data} /></Row>;
        return row && <Image key={m.id} source={{ uri: row.data }} accessibilityLabel="تصویر کارت" resizeMode="contain" style={{ width: "100%", height: small ? 80 : 200, borderRadius: 12 }} />;
      })}
      {text !== "" && <Rich center bold={!small} muted={small} style={small ? undefined : { fontSize: 24, lineHeight: 40 }}>{card[side]}</Rich>}
      {!small && /[a-z]/i.test(text) && isLatin(text) && <Row style={{ justifyContent: "center" }}><Speak text={spoken(card[side])} /></Row>}
    </>
  );
}

export default function Review() {
  const { deck } = useLocalSearchParams<{ deck?: string }>();
  const s = useStore();
  const [shown, setShown] = useState("");
  const [done, setDone] = useState(0);
  // A sitting is short. After it, the learner chooses to go on or stop.
  const [sat, setSat] = useState(0);
  const [extra, setExtra] = useState(0);
  const [leaving, setLeaving] = useState<{ id: string; way: Way } | null>(null);
  const [, tick] = useState(0);
  const { job, error, run } = useJob();
  // Coming back to this tab looks at the clock again and starts a new count.
  useFocusEffect(useCallback(() => {
    setDone(0);
    setSat(0);
    setExtra(0);
    tick((n) => n + 1);
  }, []));

  const deckRow = deck ? s.get("decks", deck) : undefined;
  const perDay = getPerDay(s);
  const { queue, waiting, nextDue } = cardQueue({ cards: s.all("cards"), reviews: s.all("reviews") }, { perDay, deckId: deckRow?.id, extra });
  const resting = done - sat >= SITTING && queue.length > 0;
  const card = resting ? undefined : queue[0];
  const id = card ? `${card.id}${card.due}` : "";
  const open = shown === id;
  const settled = useSettled(`${id}${open}`);

  if (!card)
    return (
      <Screen>
        <Card>
          <H1>{resting ? "این نوبت تمام شد" : done > 0 ? "مرورهای امروز تمام شد" : "الان کارتی برای مرور نیست"}</H1>
          <T muted style={{ marginBottom: 16 }}>
            {done > 0 ? `${fa(done)} کارت را مرور کردی. ` : ""}
            {resting ? `${fa(queue.length)} کارت دیگر مانده. می‌توانی بعداً ادامه بدهی.` : nextDue ? `کارت بعدی: ${dateLabel(nextDue)}.` : waiting === 0 ? "هنوز کارتی نساخته‌ای." : ""}
            {!resting && waiting > 0 ? ` ${fa(waiting)} کارت تازه برای روزهای بعد مانده.` : ""}
          </T>
          <Row>
            {resting ? (
              <>
                <Btn onPress={() => setSat(done)}>ادامه</Btn>
                <Btn kind="ghost" onPress={() => router.navigate("/")}>فعلاً بس است</Btn>
              </>
            ) : (
              <>
                <NextStep after="review" />
                {waiting > 0 && <Btn kind="ghost" onPress={() => setExtra(extra + perDay)}>{fa(Math.min(perDay, waiting))} کارت تازهٔ دیگر</Btn>}
                {deckRow ? <Btn kind="ghost" onPress={() => router.setParams({ deck: undefined })}>همهٔ دسته‌ها</Btn>
                  : nextDue && waiting === 0 && <Btn kind="ghost" onPress={() => tick((n) => n + 1)}>بررسی دوباره</Btn>}
              </>
            )}
          </Row>
        </Card>
      </Screen>
    );

  const at = done - sat;
  const total = Math.min(SITTING, at + queue.length);
  const rate = (g: Grade) => run("rate", async () => {
    // The card leaves first. Saving at once would swap its text in mid air.
    setLeaving({ id, way: g === 1 ? "again" : "good" });
    await exitTime();
    if (await recordReview(s, card.id, g, card.due)) setDone((n) => n + 1);
  }, "امتیاز ذخیره نشد. دوباره انتخاب کن.").finally(() => setLeaving(null));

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
      <Row between>
        <T muted small>{deckRow ? `${deckRow.name} · ` : ""}کارت {fa(at + 1)} از {fa(total)}</T>
        {open && <Btn kind="quiet" onPress={() => router.push({ pathname: "/card", params: { id: card.id } })}>ویرایش</Btn>}
      </Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, overflow: "hidden" }}>
        <View style={{ height: 8, width: `${(at / total) * 100}%`, backgroundColor: C.ink }} />
      </View>
      <Deal key={id} leave={leaving?.id === id ? leaving.way : undefined}>
        <Flip open={open}
          front={<Card style={FACE}><Side card={card} side="front" /></Card>}
          back={
            <Card style={FACE}>
              <Side card={card} side="front" small />
              <View style={{ height: 1, backgroundColor: C.line, marginVertical: 16 }} />
              <Side card={card} side="back" />
              {card.fa && <T muted center>{card.fa}</T>}
              {card.example && <En muted small center>{card.example}</En>}
            </Card>
          } />
      </Deal>
      {!open && <T muted small center>اول از حافظه جواب بده، بعد پاسخ را ببین.</T>}
    </Screen>
  );
}
