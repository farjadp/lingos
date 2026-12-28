import {
  CARD_KIND_FA, CARD_KINDS, cardTags, draftCards, fa, isMine, MARK, normalize, parseTags, plainText, readMyWords, sameWord, uid, wordAt, wordOfCard, wrapText,
  type CardKind, type CardMedia, type Media, type VoiceLang,
} from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Image, Pressable, View, type TextInputInstance } from "react-native";
import { Bold, Camera, Highlighter, ImageIcon, Italic, Pin, RemoveFormatting, Underline, type LucideIcon } from "./icons";
import { NOT_SAVED, useContent, useJob, useStore } from "./lib/app";
import { addMyWords, changeCard, saveCards, saveMyWord } from "./lib/data";
import { pickPhoto } from "./lib/device";
import { Mic, QUIET, type MicState } from "./mic";
import { Btn, C, Card, Choose, Extra, Field, H1, Label, Mix, Notice, Problem, Rich, RichField, Row, Screen, T } from "./ui";

type Side = "front" | "back";
type Name = Side | "example" | "tags";
type Kind = "word" | CardKind | "many";
type Picture = Media & Pick<CardMedia, "side">;
const NEW_DECK = "+";
/** The deck for words. It is made with the first word. */
const WORDS = "واژه‌ها";
const WORDS_DECK = "words";
const EMPTY = { front: "", back: "", example: "", fa: "" };
const KINDS: { v: Kind; t: string; note: string }[] = [
  { v: "word", t: "واژه", note: "معنی را می‌بینی و انگلیسی را به یاد می‌آوری. در فهرست واژه‌ها هم می‌ماند." },
  ...CARD_KINDS.map((v) => ({ v, t: CARD_KIND_FA[v].name, note: CARD_KIND_FA[v].about })),
  { v: "many", t: "چند واژه با هم", note: "یک فهرست را یک‌جا بچسبان. هر روز فقط سهم همان روز را می‌بینی." },
];
/** Deck, type, tags and pinned sides stay for the next card while the app is open. */
let last = { kind: "basic" as Kind, deck: "", tags: "", pins: [] as Side[], front: "", back: "" };

const Tool = ({ Icon, label, on, small, onPress }: { Icon: LucideIcon; label: string; on?: boolean; small?: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} hitSlop={small ? 4 : 0} onPress={onPress}
    style={({ pressed }) => ({ ...(small ? { width: 36 } : { flex: 1, maxWidth: 48 }), height: small ? 36 : 44, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: on ? C.ink : pressed ? C.line : undefined })}>
    <Icon size={small ? 16 : 20} color={on ? C.white : small ? C.muted : C.ink} />
  </Pressable>
);
const Line = () => <View style={{ width: 1, height: 24, backgroundColor: "#B9B5AC", marginHorizontal: 2 }} />;

/** One editor for words and cards, new or changed. The tools stay above the keyboard. */
export default function CardEditor({ word: forWord }: { word?: boolean }) {
  const { id, deck, text = "" } = useLocalSearchParams<{ id?: string; deck?: string; text?: string }>();
  const s = useStore();
  const { word: words } = useContent();
  const decks = s.all("decks");
  const all = s.all("cards");
  // A word and its card are one thing here, whichever of the two was opened.
  const [card] = useState(() => (id ? (forWord ? all.find((c) => c.sourceId === id) : s.get("cards", id)) : undefined));
  const [mine] = useState(() => words.find((w) => isMine(w) && w.id === (forWord ? id : card?.sourceId)));
  const edit = !!(card || mine);
  const [kind, setKind] = useState<Kind>(mine ? "word" : card ? "basic" : forWord ? "word" : last.kind);
  const pinned = (n: Side) => !edit && last.pins.includes(n);
  const [f, setF] = useState(() =>
    card ? { front: card.front, back: card.back, example: card.example ?? "", fa: card.fa ?? "" }
    : mine ? { ...EMPTY, front: mine.fa.join("، "), back: mine.headword, example: mine.example }
    : text ? { ...EMPTY, [/[a-z]/i.test(text) ? "back" : "front"]: text }
    : forWord ? EMPTY : { ...EMPTY, front: pinned("front") ? last.front : "", back: pinned("back") ? last.back : "" });
  const [pins, setPins] = useState(last.pins);
  const [many, setMany] = useState("");
  const [tags, setTags] = useState(edit ? (card?.tags ?? []).join("، ") : last.tags);
  const [picked, setPicked] = useState(card?.deckId ?? deck ?? "");
  const [deckName, setDeckName] = useState("");
  const [pictures, setPictures] = useState<Picture[]>(() => (card?.media ?? []).flatMap((m) => {
    const row = s.get("media", m.id);
    return row ? [{ ...row, side: m.side }] : [];
  }));
  const [msg, setMsg] = useState<{ text: string; ok?: boolean }>({ text: "" });
  const [mic, setMic] = useState<MicState & { at?: string }>(QUIET);
  const { job, error, run } = useJob();
  const isWord = kind === "word";
  const cloze = kind === "cloze";
  const list = kind === "many";
  const first: Side = isWord ? "back" : "front";
  // The last selection. A button takes the focus, but the chosen words must stay chosen.
  const at = useRef<{ name: Name; start: number; end: number }>({ name: first, start: 0, end: 0 });
  const boxes = useRef<Partial<Record<Side, TextInputInstance | null>>>({});

  const deckList = [...decks.map((d) => ({ v: d.id, t: d.name })), ...(decks.some((d) => d.name === WORDS) ? [] : [{ v: WORDS_DECK, t: WORDS }]), { v: NEW_DECK, t: "دستهٔ تازه…" }];
  const usual = isWord ? decks.find((d) => d.name === WORDS)?.id ?? WORDS_DECK : last.deck;
  const deckId = [picked, usual].find((x) => deckList.some((d) => d.v === x)) ?? deckList[0].v;

  const focusOn = (name: Name) => { at.current = { name, start: 0, end: 0 }; };
  const write = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setMsg({ text: "" }); };
  const wrap = (marks: readonly [string, string]) => {
    const { name } = at.current;
    if (name === "example" || name === "tags") return setMsg({ text: "این خانه متن ساده است. قالب را روی دو طرف کارت بزن." });
    let { start, end } = at.current;
    if (start === end) [start, end] = wordAt(f[name], start);
    if (start === end) return setMsg({ text: "مکان‌نما را روی یک کلمه بگذار یا عبارتی را انتخاب کن." });
    const r = wrapText(f[name], start, end, marks);
    at.current = { name, start: r.start, end: r.end };
    write(name)(r.text);
  };
  const side = (): Side => (cloze ? "front" : at.current.name === "back" || at.current.name === "front" ? at.current.name : first);
  const clean = () => { const n = side(); write(n)(plainText(f[n])); };
  const addPicture = (from: "camera" | "library") => run("pick", async () => {
    const to = side();
    const data = await pickPhoto(from, 800);
    if (data) setPictures((l) => [...l, { id: uid(), data, side: to }]);
  });
  const change = (k: Kind) => {
    setKind(k);
    setMsg({ text: "" });
    focusOn(k === "word" ? "back" : "front");
  };

  const front = normalize(plainText(f.front));
  const twin = front && !cloze && !isWord ? all.find((c) => c.id !== card?.id && normalize(plainText(c.front)) === front) : undefined;
  const cards = list ? [] : draftCards({ kind: isWord ? "basic" : kind, front: f.front, back: f.back, media: pictures.map(({ id, side }) => ({ id, side })) });
  const own = isWord ? wordOfCard(f, mine?.id) : null;
  const same = isWord && plainText(f.back).trim() ? sameWord(words.filter((w) => w.id !== mine?.id), plainText(f.back)) : undefined;
  const rows = readMyWords(list ? many : "", words);
  const chosen = parseTags(tags);
  const more = cardTags(all).slice(0, 8).filter((t) => !chosen.includes(t));
  const ready = list ? rows.words.length > 0 : cards.length > 0 && (!isWord || (!!own && !same)) && (deckId !== NEW_DECK || deckName.trim() !== "");

  const save = () => run("save", async () => {
    if (list) {
      await addMyWords(s, rows.words);
      setMany("");
      return setMsg({ ok: true, text: `${fa(rows.words.length)} واژه اضافه شد. هر روز فقط سهم همان روز را می‌بینی.` });
    }
    const to = deckId === NEW_DECK ? { name: deckName } : deckId === WORDS_DECK ? { name: WORDS } : { id: deckId };
    const used = new Set(cards.flatMap((c) => c.media ?? []).map((m) => m.id));
    const media = pictures.filter((p) => used.has(p.id)).map((p) => ({ id: p.id, data: p.data }));
    const extra = { example: f.example.trim() || undefined, fa: f.fa.trim() || undefined, tags: chosen.length ? chosen : undefined };
    let added = 0;
    if (own) {
      if (!(await saveMyWord(s, own, to, { ...cards[0], ...extra }, media))) return setMsg({ text: "همین کارت در این دسته هست." });
    } else if (card) await changeCard(s, card.id, to, { ...cards[0], ...extra }, media);
    else {
      const r = await saveCards(s, to, cards, extra, media);
      added = r.added;
      if (!added) return setMsg({ text: "همین کارت در این دسته هست." });
      last.deck = r.id;
      setPicked(r.id);
    }
    if (edit) return router.back();
    if (own && deckId === NEW_DECK) setPicked(s.all("decks").find((d) => d.name === deckName.trim())?.id ?? "");
    setDeckName("");
    const keep = (n: Side) => (!isWord && pins.includes(n) ? f[n] : "");
    last = { ...last, tags, pins, front: keep("front"), back: keep("back"), kind: isWord ? last.kind : kind };
    setF({ ...EMPTY, front: keep("front"), back: keep("back") });
    setPictures(pictures.filter((p) => !isWord && pins.includes(p.side)).map((p) => ({ ...p, id: uid() })));
    const next = !cloze && keep(first) ? "back" : first;
    focusOn(next);
    boxes.current[next]?.focus();
    setMsg({ ok: true, text: `${own ? `«${own.headword}»` : added > 1 ? `${fa(added)} کارت` : "کارت"} اضافه شد و آمادهٔ اولین مرور است.` });
  }, NOT_SAVED);

  if (id && !edit) return <Screen back><H1>این کارت پیدا نشد</H1></Screen>;

  // In a word, each field has one language. Elsewhere the learner picks it.
  const mics = (n: Name, langs: VoiceLang[]) => langs.filter((l) => mic.state === "" || mic.at === n + l).map((l) => (
    <View key={n + l} style={{ flexDirection: "row", alignItems: "center" }}>
      {langs.length > 1 && <T muted style={{ fontSize: 12, lineHeight: 16 }}>{l === "fa" ? "فا" : "EN"}</T>}
      <Mic small lang={l} color={C.muted} onState={(x) => setMic({ ...x, at: n + l })}
        onText={(t) => {
          const old = (n === "tags" ? tags : f[n]).trim();
          (n === "tags" ? setTags : write(n))(old ? `${old}${n === "tags" ? "،" : ""} ${t}` : t);
        }} />
    </View>
  ));
  const box = (n: Side, label: string, en?: boolean) => (
    <View style={{ gap: 8 }}>
      <RichField ref={(x) => { boxes.current[n] = x; }} label={label} en={en} value={f[n]} onChangeText={write(n)} autoFocus={!edit && n === first && !f[n]}
        autoCapitalize={en ? "none" : "sentences"} editable={mic.state === ""}
        onFocus={() => { if (at.current.name !== n) focusOn(n); }}
        onSelectionChange={(e) => { at.current = { name: n, ...e.nativeEvent.selection }; }}
        side={<>
          {mics(n, en === undefined ? ["fa", "en"] : [en ? "en" : "fa"])}
          {!edit && !isWord && <Tool small Icon={Pin} on={pins.includes(n)} label={`نگه‌داشتن ${label} برای کارت بعدی`}
            onPress={() => { const p = pins.includes(n) ? pins.filter((x) => x !== n) : [...pins, n]; last.pins = p; setPins(p); }} />}
        </>} />
      {pictures.some((p) => p.side === n) && <Row>{pictures.filter((p) => p.side === n).map((p) => (
        <View key={p.id}>
          <Image source={{ uri: p.data }} accessibilityLabel="تصویر کارت" style={{ width: 96, height: 96, borderRadius: 8 }} />
          <Btn kind="quiet" danger label="برداشتن تصویر" onPress={() => setPictures(pictures.filter((x) => x.id !== p.id))}>بردار</Btn>
        </View>
      ))}</Row>}
    </View>
  );
  const tools = (
    <View accessibilityRole="toolbar" style={{ flexDirection: "row", alignItems: "center", marginHorizontal: -8 }}>
      {cloze && <Btn kind="quiet" onPress={() => wrap(["{{", "}}"])}>جای خالی</Btn>}
      <Tool Icon={Bold} label="پررنگ" onPress={() => wrap([MARK.b, MARK.b])} />
      <Tool Icon={Italic} label="کج" onPress={() => wrap([MARK.i, MARK.i])} />
      <Tool Icon={Underline} label="زیرخط" onPress={() => wrap([MARK.u, MARK.u])} />
      <Tool Icon={Highlighter} label="هایلایت" onPress={() => wrap([MARK.h, MARK.h])} />
      <Tool Icon={RemoveFormatting} label="پاک کردن قالب" onPress={clean} />
      <Line />
      <Tool Icon={ImageIcon} label="افزودن تصویر" onPress={() => addPicture("library")} />
      <Tool Icon={Camera} label="گرفتن عکس" onPress={() => addPicture("camera")} />
    </View>
  );

  return (
    <Screen back title={<T bold>{mine ? "ویرایش واژه" : card ? "ویرایش کارت" : isWord || list ? "واژهٔ تازه" : "کارت تازه"}</T>} footer={
      <>
        {!list && tools}
        {mic.state !== "" && <T muted small alert>{mic.state === "on" ? "ضبط می‌شود. بعد از پایان، سرور خودت آن را متن می‌کند." : "در حال نوشتن حرف تو…"}</T>}
        <Problem>{mic.error || error}</Problem>
        {msg.text !== "" && <Notice ok={msg.ok}>{msg.text}</Notice>}
        <Btn wide disabled={!ready || !!job || mic.state !== ""} onPress={save}>
          {edit ? "ذخیرهٔ تغییر" : list ? (rows.words.length ? `افزودن ${fa(rows.words.length)} واژه` : "افزودن") : isWord ? "افزودن واژه" : cards.length > 1 ? `افزودن ${fa(cards.length)} کارت` : "افزودن کارت"}
        </Btn>
      </>
    }>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {!edit && <Choose label="نوع" value={kind} onChange={change} options={KINDS} />}
        {!list && <Choose label="دسته" value={deckId} onChange={setPicked} options={deckList} />}
      </View>
      {!list && deckId === NEW_DECK && <Field label="نام دسته" value={deckName} onChangeText={setDeckName} placeholder="مثلاً: گزارش مدیریتی" />}
      {mine && !card && <T muted small>با ذخیره، کارت این واژه هم به مرور اضافه می‌شود.</T>}

      {list ? (
        <Card>
          <Field label="هر واژه در یک خط، بعد معنی‌اش" voice={[]} tall value={many} onChangeText={(v) => { setMany(v); setMsg({ text: "" }); }}
            placeholder="deadline: مهلت" note="مثال انگلیسی را می‌توانی بعد از یک خط تیره بنویسی." />
          {rows.words.slice(0, 5).map((w) => <T small key={w.id}><Mix>{w.headword}</Mix>: {w.fa.join("، ")}</T>)}
          {rows.words.length > 5 && <T muted small>و {fa(rows.words.length - 5)} واژهٔ دیگر</T>}
          {rows.errors.length > 0 && <Problem>{rows.errors.slice(0, 5).map((e) => `خط ${fa(e.line)}: ${e.message}`).join("\n") + (rows.errors.length > 5 ? `\nو ${fa(rows.errors.length - 5)} خط دیگر` : "")}</Problem>}
        </Card>
      ) : (
        <>
          <View style={{ gap: 8 }}>
            {isWord ? box("back", "واژه یا عبارت انگلیسی", true) : box("front", cloze ? "جمله" : "روی کارت")}
            {same && <Problem>{`این واژه از قبل هست: ${same.fa.join("، ")}`}</Problem>}
            {twin && <Problem>{`کارتی با همین رو داری: ${plainText(twin.back)}`}</Problem>}
            {isWord ? box("front", "معنی فارسی، با ویرگول جدا کن", false) : !cloze && box("back", "پشت کارت")}
            {isWord && (
              <RichField label="مثال (اختیاری)" en side={mics("example", ["en"])} value={f.example} onChangeText={write("example")} editable={mic.state === ""}
                onFocus={() => { if (at.current.name !== "example") focusOn("example"); }} />
            )}
            <RichField label="برچسب‌ها (اختیاری)" en={false} side={mics("tags", ["fa"])} editable={mic.state === ""} onFocus={() => focusOn("tags")} value={tags} onChangeText={setTags} placeholder="جلسه، گزارش" placeholderTextColor="#77736B" />
            {more.length > 0 && <Row>{more.map((t) => <Btn key={t} kind="quiet" onPress={() => setTags([...chosen, t].join("، "))}>{`#${t}`}</Btn>)}</Row>}
          </View>
          {(kind === "both" || cloze) && cards.length > 0 && (
            <Card>
              <Label>{`${fa(cards.length)} کارت ساخته می‌شود`}</Label>
              {cards.map((c, i) => (
                <View key={i} style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
                  <Rich>{c.front || "تصویر"}</Rich>
                  <Rich muted>{c.back || "تصویر"}</Rich>
                </View>
              ))}
            </Card>
          )}
          <Extra title={isWord ? "یادداشت" : "مثال و یادداشت"}>
            {!isWord && <Field label="مثال (اختیاری)" en value={f.example} onChangeText={write("example")} />}
            <Field label="معنی یا یادداشت فارسی (اختیاری)" value={f.fa} onChangeText={write("fa")} />
          </Extra>
          <T muted small>متن و عکس فقط روی همین گوشی و در فایل پشتیبان تو می‌ماند.</T>
        </>
      )}
    </Screen>
  );
}
