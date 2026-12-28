import {
  CARD_KIND_FA, CARD_KINDS, cardTags, draftCards, fa, MARK, normalize, parseTags, plainText, uid, wrapText,
  type CardKind, type CardMedia, type Media,
} from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Bold, Camera, Highlighter, ImageIcon, Italic, Underline, type LucideIcon } from "@/icons";
import { NOT_SAVED, useJob, useStore } from "@/lib/app";
import { changeCard, saveCards } from "@/lib/data";
import { pickPhoto } from "@/lib/device";
import { Btn, C, Card, Chips, Extra, Field, H1, Label, Lead, Notice, Pick, Problem, Rich, Row, Screen, T } from "@/ui";

type Name = "front" | "back";
type Picture = Media & Pick<CardMedia, "side">;
const NEW_DECK = "+";
const EMPTY = { front: "", back: "", example: "", fa: "" };
/** Deck, type and tags stay for the next card while the app is open. */
let last = { kind: "basic" as CardKind, deck: "", tags: "" };

const Tool = ({ Icon, label, onPress }: { Icon: LucideIcon; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: pressed ? C.line : undefined })}>
    <Icon size={20} color={C.ink} />
  </Pressable>
);

/** Make a card, or change one. Marks are written into the text and shown as they will look below it. */
export default function CardEditor() {
  const { id, deck } = useLocalSearchParams<{ id?: string; deck?: string }>();
  const s = useStore();
  const decks = s.all("decks");
  const all = s.all("cards");
  const [card] = useState(() => (id ? s.get("cards", id) : undefined));
  const [kind, setKind] = useState<CardKind>(card ? "basic" : last.kind);
  const [f, setF] = useState(card ? { front: card.front, back: card.back, example: card.example ?? "", fa: card.fa ?? "" } : EMPTY);
  const [tags, setTags] = useState(card ? (card.tags ?? []).join("، ") : last.tags);
  const wanted = card?.deckId ?? deck ?? last.deck;
  const [deckId, setDeckId] = useState(decks.some((d) => d.id === wanted) ? wanted : decks[0]?.id ?? NEW_DECK);
  const [deckName, setDeckName] = useState("");
  const [pictures, setPictures] = useState<Picture[]>(() => (card?.media ?? []).flatMap((m) => {
    const row = s.get("media", m.id);
    return row ? [{ ...row, side: m.side }] : [];
  }));
  const [msg, setMsg] = useState("");
  const { job, error, run } = useJob();
  const cloze = kind === "cloze";
  // The last selection. A button takes the focus, but the chosen words must stay chosen.
  const picked = useRef<{ name: Name; start: number; end: number }>({ name: "front", start: 0, end: 0 });

  const write = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setMsg(""); };
  const wrap = (marks: readonly [string, string]) => {
    const { name, start, end } = picked.current;
    if (start === end) return setMsg("اول کلمه یا عبارت را در متن انتخاب کن.");
    const r = wrapText(f[name], start, end, marks);
    picked.current = { name, start: r.start, end: r.end };
    write(name)(r.text);
  };
  const addPicture = (from: "camera" | "library") => run("pick", async () => {
    const side = cloze ? "front" : picked.current.name;
    const data = await pickPhoto(from, 800);
    if (data) setPictures((l) => [...l, { id: uid(), data, side }]);
  });

  const front = normalize(plainText(f.front));
  const twin = front && !cloze ? all.find((c) => c.id !== card?.id && normalize(plainText(c.front)) === front) : undefined;
  const cards = draftCards({ kind, front: f.front, back: f.back, media: pictures.map(({ id, side }) => ({ id, side })) });
  const chosen = parseTags(tags);
  const more = cardTags(all).slice(0, 8).filter((t) => !chosen.includes(t));
  const marked = f.front !== plainText(f.front) || f.back !== plainText(f.back);

  const save = () => run("save", async () => {
    const to = deckId === NEW_DECK ? { name: deckName } : { id: deckId };
    const used = new Set(cards.flatMap((c) => c.media ?? []).map((m) => m.id));
    const media = pictures.filter((p) => used.has(p.id)).map((p) => ({ id: p.id, data: p.data }));
    const extra = { example: f.example.trim() || undefined, fa: f.fa.trim() || undefined, tags: chosen.length ? chosen : undefined };
    if (card) {
      await changeCard(s, card.id, to, { ...cards[0], ...extra }, media);
      return router.back();
    }
    const r = await saveCards(s, to, cards, extra, media);
    setDeckId(r.id);
    setDeckName("");
    last = { kind, deck: r.id, tags };
    if (!r.added) return setMsg("همین کارت در این دسته هست.");
    setF(EMPTY);
    setPictures([]);
    picked.current = { name: "front", start: 0, end: 0 };
    setMsg(`${r.added > 1 ? `${fa(r.added)} کارت` : "کارت"} اضافه شد و آمادهٔ اولین مرور است.`);
  }, NOT_SAVED);

  if (id && !card) return <Screen back><H1>این کارت پیدا نشد</H1></Screen>;
  const side = (n: Name, label: string) => (
    <View>
      <Field label={label} tall voice={["fa", "en"]} value={f[n]} onChangeText={write(n)}
        onSelectionChange={(e) => { picked.current = { name: n, ...e.nativeEvent.selection }; }} />
      <Row>{pictures.filter((p) => p.side === n).map((p) => (
        <View key={p.id}>
          <Image source={{ uri: p.data }} accessibilityLabel="تصویر کارت" style={{ width: 96, height: 96, borderRadius: 8 }} />
          <Btn kind="quiet" danger label="برداشتن تصویر" onPress={() => setPictures(pictures.filter((x) => x.id !== p.id))}>بردار</Btn>
        </View>
      ))}</Row>
    </View>
  );

  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        {msg !== "" && <Notice ok>{msg}</Notice>}
        <Btn wide disabled={!cards.length || (deckId === NEW_DECK && !deckName.trim()) || !!job} onPress={save}>
          {card ? "ذخیرهٔ تغییر" : cards.length > 1 ? `افزودن ${fa(cards.length)} کارت` : "افزودن کارت"}
        </Btn>
      </>
    }>
      <View>
        <H1>{card ? "ویرایش کارت" : "کارت تازه"}</H1>
        {!card && <Lead>{CARD_KIND_FA[kind].about}</Lead>}
      </View>
      {!card && <Chips label="نوع کارت" value={kind} onChange={(k) => { setKind(k); picked.current = { name: "front", start: 0, end: 0 }; }} options={CARD_KINDS.map((v) => ({ v, t: CARD_KIND_FA[v].name }))} />}
      <Card>
        <View accessibilityRole="toolbar" style={{ flexDirection: "row", flexWrap: "wrap", backgroundColor: C.paper, borderRadius: 12, padding: 4, marginBottom: 16 }}>
          <Tool Icon={Bold} label="پررنگ" onPress={() => wrap([MARK.b, MARK.b])} />
          <Tool Icon={Italic} label="کج" onPress={() => wrap([MARK.i, MARK.i])} />
          <Tool Icon={Underline} label="زیرخط" onPress={() => wrap([MARK.u, MARK.u])} />
          <Tool Icon={Highlighter} label="هایلایت" onPress={() => wrap([MARK.h, MARK.h])} />
          <Tool Icon={ImageIcon} label="افزودن تصویر" onPress={() => addPicture("library")} />
          <Tool Icon={Camera} label="گرفتن عکس" onPress={() => addPicture("camera")} />
          {cloze && <Btn kind="ghost" onPress={() => wrap(["{{", "}}"])}>جای خالی</Btn>}
        </View>
        {side("front", cloze ? "جمله" : "روی کارت")}
        {twin && <Problem>{`کارتی با همین رو داری: ${plainText(twin.back)}`}</Problem>}
        {!cloze && side("back", "پشت کارت")}
        {(kind !== "basic" || marked) && cards.length > 0 && (
          <View style={{ gap: 8 }}>
            <Label>{kind === "basic" ? "کارت این‌طور دیده می‌شود" : `${fa(cards.length)} کارت ساخته می‌شود`}</Label>
            {cards.map((c, i) => (
              <View key={i} style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
                <Rich>{c.front || "تصویر"}</Rich>
                <Rich muted>{c.back || "تصویر"}</Rich>
              </View>
            ))}
          </View>
        )}
      </Card>
      <Card>
        <Pick label="دسته" value={deckId} options={[...decks.map((d) => ({ v: d.id, t: d.name })), { v: NEW_DECK, t: "دستهٔ تازه" }]} onChange={setDeckId} />
        {deckId === NEW_DECK && <Field label="نام دسته" value={deckName} onChangeText={setDeckName} placeholder="مثلاً: گزارش مدیریتی" />}
        <Field label="برچسب‌ها (اختیاری)" value={tags} onChangeText={setTags} note="با ویرگول جدا کن: جلسه، گزارش" />
        {more.length > 0 && <Row>{more.map((t) => <Btn key={t} kind="quiet" onPress={() => setTags([...chosen, t].join("، "))}>{`#${t}`}</Btn>)}</Row>}
      </Card>
      <Extra title="مثال و یادداشت">
        <Field label="مثال (اختیاری)" en value={f.example} onChangeText={write("example")} />
        <Field label="معنی یا یادداشت فارسی (اختیاری)" value={f.fa} onChangeText={write("fa")} />
      </Extra>
      <T muted small>عکس و متن کارت فقط روی همین گوشی و در فایل پشتیبان تو می‌ماند.</T>
    </Screen>
  );
}
