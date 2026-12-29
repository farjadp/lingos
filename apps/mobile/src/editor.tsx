import {
  CARD_KIND_FA, CARD_KINDS, cardTags, draftCards, fa, HIGHLIGHTS, COLORS, isMine, mediaLabel, normalize, parseTags, plainText, readMyWords, sameWord, uid, wordOfCard,
  type CardKind, type CardMedia, type Media, type RichAction, type RichState, type VoiceLang,
} from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import { Image, Pressable, View, type ScrollViewInstance } from "react-native";
import {
  Baseline, Bold, Camera, CircleDot, FileAudio, Highlighter, ImageIcon, Italic, List, ListOrdered, Pin, Plus, RemoveFormatting, Square, Subscript, Superscript, Underline, type LucideIcon,
} from "./icons";
import { NOT_SAVED, useContent, useJob, useStore } from "./lib/app";
import { addMyWords, changeCard, saveCards, saveMyWord } from "./lib/data";
import { pickPhoto, pickSound, readRecording, soundData } from "./lib/device";
import { moved } from "./lib/fields";
import { Mic, QUIET, Recorder, type MicState } from "./mic";
import RichDom, { type RichRef } from "./richdom";
import { Boxed, BoxField, Btn, C, Card, Choose, Extra, Field, H1, Label, Mix, Notice, Problem, Rich, Row, Screen, SoundBtn, T } from "./ui";

type Side = "front" | "back";
type Name = Side | "example" | "tags";
type Kind = "word" | CardKind | "many";
type Picture = Media & Pick<CardMedia, "side" | "kind">;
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

/** The phone gives the keyboard to the web view first, then the page puts the cursor in its field. */
const focusOn = (r?: RichRef | null) => {
  (r as { requestFocus?: () => void } | null | undefined)?.requestFocus?.();
  r?.act?.("focus");
};
type Boxes = Partial<Record<Side, RefObject<RichRef | null>>>;
/** Expo fills an empty ref once, so each field that opens needs a ref of its own. */
function RichSide({ name, boxes, autoFocus, onHeight, ...p }: ComponentProps<typeof RichDom> & { name: Side; boxes: RefObject<Boxes>; autoFocus?: boolean }) {
  const own = useRef<RichRef>(null);
  useEffect(() => void (boxes.current[name] = own), [boxes, name]);
  const opened = useRef(false);
  return <RichDom ref={own} {...p} onHeight={async (h) => {
    onHeight(h);
    // The first height says that the page inside is ready.
    if (!opened.current && autoFocus) focusOn(own.current);
    opened.current = true;
  }} />;
}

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
    return row ? [{ ...row, ...m }] : [];
  }));
  const [msg, setMsg] = useState<{ text: string; ok?: boolean }>({ text: "" });
  const [mic, setMic] = useState<MicState & { at?: string }>(QUIET);
  const { job, error, run } = useJob();
  const isWord = kind === "word";
  const cloze = kind === "cloze";
  const list = kind === "many";
  const first: Side = isWord ? "back" : "front";
  // The field that the tools work on.
  const [at, setAt] = useState<Name>(first);
  const boxes = useRef<Boxes>({});
  const left = useRef<Name>(at);
  useEffect(() => {
    moved(boxes.current, left.current, at);
    left.current = at;
  }, [at]);
  // Text that this screen writes itself. What the learner types stays in the field as it is.
  const [rev, setRev] = useState(0);
  const [heights, setHeights] = useState<Partial<Record<Side, number>>>({});
  const [on, setOn] = useState<RichState>([]);
  const [row, setRow] = useState<"" | "color" | "highlight" | "more">("");
  const [sound, setSound] = useState<"" | "on" | "stopping">("");
  const soundSide = useRef<Side>(first);
  const [soundError, setSoundError] = useState("");
  // The keyboard covers half of the screen, so the line being written is moved into view.
  const scroll = useRef<ScrollViewInstance>(null);
  const tops = useRef<Record<string, number>>({});
  const show = (n: Side, caret: number) => scroll.current?.scrollTo({ y: Math.max(0, (tops.current.all ?? 0) + (tops.current[n] ?? 0) - 16 + Math.max(0, caret - 120)), animated: true });

  const deckList = [...decks.map((d) => ({ v: d.id, t: d.name })), ...(decks.some((d) => d.name === WORDS) ? [] : [{ v: WORDS_DECK, t: WORDS }]), { v: NEW_DECK, t: "دستهٔ تازه…" }];
  const usual = isWord ? decks.find((d) => d.name === WORDS)?.id ?? WORDS_DECK : last.deck;
  const deckId = [picked, usual].find((x) => deckList.some((d) => d.v === x)) ?? deckList[0].v;

  const write = (k: keyof typeof f) => (v: string) => { setF((o) => ({ ...o, [k]: v })); setMsg({ text: "" }); };
  /** Written by the app, not typed: the field has to show it. */
  const put = (k: keyof typeof f, v: string) => { write(k)(v); setRev((n) => n + 1); };
  const side = (): Side => (cloze ? "front" : at === "back" || at === "front" ? at : first);
  const act = (a: RichAction) => {
    if (at === "example" || at === "tags") return setMsg({ text: "این خانه متن ساده است. قالب را روی دو طرف کارت بزن." });
    setMsg({ text: "" });
    boxes.current[side()]?.current?.act?.(a);
    if (row !== "more") setRow("");
  };
  const addSound = (data: string, to: Side) => setPictures((l) => [...l, { id: uid(), data, side: to, kind: "audio" }]);
  const recorded = useCallback(async (uri: string) => {
    setSound("");
    try {
      const data = soundData(await readRecording(uri));
      setPictures((l) => [...l, { id: uid(), data, side: soundSide.current, kind: "audio" }]);
    } catch {
      setSoundError("ضبط صدا انجام نشد. دوباره امتحان کن.");
    }
  }, []);
  const notRecorded = useCallback((m: string) => { setSound(""); setSoundError(m); }, []);
  const record = () => {
    if (sound) return setSound("stopping");
    soundSide.current = side();
    setSoundError("");
    setSound("on");
  };
  const addSoundFile = () => run("pick", async () => {
    const to = side();
    const data = await pickSound();
    if (data) addSound(data, to);
  });
  const addPicture = (from: "camera" | "library") => run("pick", async () => {
    const to = side();
    const data = await pickPhoto(from, 800);
    if (data) setPictures((l) => [...l, { id: uid(), data, side: to }]);
  });
  const change = (k: Kind) => {
    setKind(k);
    setMsg({ text: "" });
    setAt(k === "word" ? "back" : "front");
  };

  const front = normalize(plainText(f.front));
  const twin = front && !cloze && !isWord ? all.find((c) => c.id !== card?.id && normalize(plainText(c.front)) === front) : undefined;
  const cards = list ? [] : draftCards({ kind: isWord ? "basic" : kind, front: f.front, back: f.back, media: pictures.map(({ id, side, kind }) => ({ id, side, ...(kind && { kind }) })) });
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
    if (edit) return router.canGoBack() ? router.back() : router.replace(forWord ? "/words" : "/decks");
    if (own && deckId === NEW_DECK) setPicked(s.all("decks").find((d) => d.name === deckName.trim())?.id ?? "");
    setDeckName("");
    const keep = (n: Side) => (!isWord && pins.includes(n) ? f[n] : "");
    last = { ...last, tags, pins, front: keep("front"), back: keep("back"), kind: isWord ? last.kind : kind };
    setF({ ...EMPTY, front: keep("front"), back: keep("back") });
    setRev((n) => n + 1);
    setPictures(pictures.filter((p) => !isWord && pins.includes(p.side)).map((p) => ({ ...p, id: uid() })));
    const next = !cloze && keep(first) ? "back" : first;
    setAt(next);
    focusOn(boxes.current[next]?.current);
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
          const text = old ? `${old}${n === "tags" ? "،" : ""} ${t}` : t;
          if (n === "tags") setTags(text);
          else put(n, text);
        }} />
    </View>
  ));
  const box = (n: Side, label: string, en?: boolean) => (
    // The key keeps a side with its own web view when another type puts it in another place.
    <View key={n} style={{ gap: 8 }} onLayout={(e) => { tops.current[n] = e.nativeEvent.layout.y; }}>
      <Boxed label={label} focus={at === n} side={<>
        {mics(n, en === undefined ? ["fa", "en"] : [en ? "en" : "fa"])}
        {!edit && !isWord && <Tool small Icon={Pin} on={pins.includes(n)} label={`نگه‌داشتن ${label} برای کارت بعدی`}
          onPress={() => { const p = pins.includes(n) ? pins.filter((x) => x !== n) : [...pins, n]; last.pins = p; setPins(p); }} />}
      </>}>
        <View style={{ height: heights[n] ?? 40 }}>
          <RichSide name={n} boxes={boxes} label={label} en={en} value={f[n]} rev={rev} readOnly={mic.state !== ""} autoFocus={!edit && n === first && !f[n]}
            onText={async (v) => write(n)(v)} onMarks={async (x) => setOn(x)} onHeight={async (h) => setHeights((o) => (o[n] === h ? o : { ...o, [n]: h }))}
            onEnter={async () => { setAt(n); setTimeout(() => show(n, 0), 350); }} onCaret={async (y) => { if (y > 120) show(n, y); }}
            onMiss={async () => setMsg({ text: "اول کلمه یا عبارتی را که باید پنهان شود انتخاب کن." })}
            dom={{ useExpoDOMWebView: false, scrollEnabled: false, hideKeyboardAccessoryView: true, keyboardDisplayRequiresUserAction: false, contentInsetAdjustmentBehavior: "never", bounces: false, style: { flex: 1 } }} />
        </View>
      </Boxed>
      {pictures.some((p) => p.side === n) && <Row>{pictures.filter((p) => p.side === n).map((p) => (
        <View key={p.id} style={p.kind && { flexDirection: "row", alignItems: "center" }}>
          {p.kind === "audio" ? <SoundBtn data={p.data} /> : <Image source={{ uri: p.data }} accessibilityLabel="تصویر کارت" style={{ width: 96, height: 96, borderRadius: 8 }} />}
          <Btn kind="quiet" danger label={p.kind === "audio" ? "برداشتن صدا" : "برداشتن تصویر"} onPress={() => setPictures(pictures.filter((x) => x.id !== p.id))}>بردار</Btn>
        </View>
      ))}</Row>}
    </View>
  );
  const open = (r: typeof row) => setRow(row === r ? "" : r);
  const lists = <>
    <Tool Icon={List} label="فهرست نقطه‌ای" on={on.includes("ul")} onPress={() => act("ul")} />
    <Tool Icon={ListOrdered} label="فهرست شماره‌دار" on={on.includes("ol")} onPress={() => act("ol")} />
  </>;
  const strip = { flexDirection: "row", alignItems: "center", marginHorizontal: -8 } as const;
  const tools = (
    <View accessibilityRole="toolbar">
      {(row === "color" || row === "highlight") && (
        <View style={strip}>
          {(row === "color" ? COLORS : HIGHLIGHTS).map((c) => (
            <Pressable key={c.mark} accessibilityRole="button" accessibilityLabel={c.name} accessibilityState={{ selected: on.includes(c.mark) }} onPress={() => act(c.mark)}
              style={{ width: 48, height: 48, borderRadius: 12, borderWidth: 2, borderColor: on.includes(c.mark) ? C.ink : "transparent", alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: "rgba(8,8,8,0.2)", backgroundColor: c.hex }} />
            </Pressable>
          ))}
          <Btn kind="quiet" onPress={() => act(row)}>بدون رنگ</Btn>
        </View>
      )}
      {row === "more" && (
        <View style={strip}>
          {cloze && lists}
          <Tool Icon={Superscript} label="بالانویس" on={on.includes("sup")} onPress={() => act("sup")} />
          <Tool Icon={Subscript} label="زیرنویس" on={on.includes("sub")} onPress={() => act("sub")} />
          <Tool Icon={RemoveFormatting} label="پاک کردن قالب" onPress={() => act("clean")} />
          <Line />
          <Tool Icon={ImageIcon} label="افزودن تصویر" onPress={() => addPicture("library")} />
          <Tool Icon={Camera} label="گرفتن عکس" onPress={() => addPicture("camera")} />
          <Tool Icon={FileAudio} label="افزودن فایل صدا" onPress={addSoundFile} />
          <Tool Icon={CircleDot} label="ضبط صدا برای کارت" onPress={() => { if (!sound && mic.state === "") record(); }} />
        </View>
      )}
      <View style={strip}>
        {cloze && <Btn kind="quiet" onPress={() => act("blank")}>جای خالی</Btn>}
        <Tool Icon={Bold} label="پررنگ" on={on.includes("b")} onPress={() => act("b")} />
        <Tool Icon={Italic} label="کج" on={on.includes("i")} onPress={() => act("i")} />
        <Tool Icon={Underline} label="زیرخط" on={on.includes("u")} onPress={() => act("u")} />
        <Tool Icon={Baseline} label="رنگ متن" on={row === "color"} onPress={() => open("color")} />
        <Tool Icon={Highlighter} label="هایلایت" on={row === "highlight"} onPress={() => open("highlight")} />
        {!cloze && lists}
        <Line />
        <Tool Icon={Plus} label="تصویر، صدا و بیشتر" on={row === "more"} onPress={() => open("more")} />
      </View>
    </View>
  );

  return (
    <Screen back scrollRef={scroll} title={<T bold>{mine ? "ویرایش واژه" : card ? "ویرایش کارت" : isWord || list ? "واژهٔ تازه" : "کارت تازه"}</T>} footer={
      <>
        {!list && tools}
        {sound !== "" && (
          <Row between>
            <T muted small alert style={{ flexShrink: 1 }}>صدا ضبط می‌شود و فقط روی همین گوشی می‌ماند.</T>
            <Btn kind="ghost" live Icon={Square} disabled={sound === "stopping"} onPress={record}>پایان ضبط</Btn>
            <Recorder stopping={sound === "stopping"} onDone={recorded} onFail={notRecorded} />
          </Row>
        )}
        {mic.state !== "" && <T muted small alert>{mic.state === "on" ? "ضبط می‌شود. بعد از پایان، هوش مصنوعی آن را متن می‌کند." : "در حال نوشتن حرف تو…"}</T>}
        <Problem>{mic.error || soundError || error}</Problem>
        {msg.text !== "" && <Notice ok={msg.ok}>{msg.text}</Notice>}
        <Btn wide disabled={!ready || !!job || mic.state !== "" || sound !== ""} onPress={save}>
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
          <View style={{ gap: 8 }} onLayout={(e) => { tops.current.all = e.nativeEvent.layout.y; }}>
            {isWord ? box("back", "واژه یا عبارت انگلیسی", true) : box("front", cloze ? "جمله" : "روی کارت")}
            {same && <Problem>{`این واژه از قبل هست: ${same.fa.join("، ")}`}</Problem>}
            {twin && <Problem>{`کارتی با همین رو داری: ${plainText(twin.back)}`}</Problem>}
            {isWord ? box("front", "معنی فارسی، با ویرگول جدا کن", false) : !cloze && box("back", "پشت کارت")}
            {isWord && (
              <BoxField label="مثال (اختیاری)" en side={mics("example", ["en"])} value={f.example} onChangeText={write("example")} editable={mic.state === ""}
                onFocus={() => setAt("example")} />
            )}
            <BoxField label="برچسب‌ها (اختیاری)" en={false} side={mics("tags", ["fa"])} editable={mic.state === ""} onFocus={() => setAt("tags")} value={tags} onChangeText={setTags} placeholder="جلسه، گزارش" />
            {more.length > 0 && <Row>{more.map((t) => <Btn key={t} kind="quiet" onPress={() => setTags([...chosen, t].join("، "))}>{`#${t}`}</Btn>)}</Row>}
          </View>
          {(kind === "both" || cloze) && cards.length > 0 && (
            <Card>
              <Label>{`${fa(cards.length)} کارت ساخته می‌شود`}</Label>
              {cards.map((c, i) => (
                <View key={i} style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
                  <Rich>{c.front || mediaLabel(c.media, "front")}</Rich>
                  <Rich muted>{c.back || mediaLabel(c.media, "back")}</Rich>
                </View>
              ))}
            </Card>
          )}
          <Extra title={isWord ? "یادداشت" : "مثال و یادداشت"}>
            {!isWord && <Field label="مثال (اختیاری)" en value={f.example} onChangeText={write("example")} />}
            <Field label="معنی یا یادداشت فارسی (اختیاری)" value={f.fa} onChangeText={write("fa")} />
          </Extra>
          <T muted small>متن، عکس و صدا فقط روی همین گوشی و در فایل پشتیبان تو می‌ماند.</T>
        </>
      )}
    </Screen>
  );
}
