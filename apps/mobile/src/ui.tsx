import { fa, isLatin, markColor, markHighlight, plainText, richLines, richRuns, ROWS, type Mark, type Run, type VoiceLang } from "@lingos/core";
import { router } from "expo-router";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type ScrollViewInstance, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Check as CheckIcon, ChevronDown, Square, Volume2, type LucideIcon } from "./icons";
import { playSound, speak } from "./lib/device";
import { Mic, QUIET, type MicState } from "./mic";
import { Rise } from "./motion";

export const C = {
  voice: "#FC2A00", voiceDark: "#BD2300", ink: "#080808", paper: "#F6F5F2", white: "#FFFFFF",
  muted: "#5F5D58", line: "#E2DFD8", ok: "#1D6B3A", darkMuted: "#B9B5AC", darkLine: "#34322E", darkCard: "#1B1A18", warm: "#FF9A85",
};
const Dark = createContext(false);
const web = Platform.OS === "web";

// Each text sets its own direction, so an English sentence never takes the order of the Persian screen.
// Phones turn "left" into "right" inside a right-to-left text. The browser build does not.
const FA: TextStyle = { direction: "rtl", writingDirection: "rtl", textAlign: web ? "right" : "left" };
// A text field does not turn sides around. Without this, an empty Persian field has its cursor on the left.
const FIELD_FA: TextStyle = { textAlign: "right" };
const EN: TextStyle = { direction: "ltr", writingDirection: "ltr", textAlign: "left" };

type TProps = { children: ReactNode; style?: StyleProp<TextStyle>; bold?: boolean; muted?: boolean; small?: boolean; center?: boolean; alert?: boolean;
  /** The learner can hold it and copy. */
  selectable?: boolean;
};
export function T({ children, style, bold, muted, small, center, alert, selectable }: TProps) {
  const dark = useContext(Dark);
  return (
    <RNText accessibilityLiveRegion={alert ? "polite" : undefined} selectable={selectable} style={[
      FA, s.text, { color: dark ? C.white : C.ink }, small && s.small, bold && s.bold,
      muted && { color: dark ? C.darkMuted : C.muted }, center && { textAlign: "center" }, style,
    ]}>{children}</RNText>
  );
}
export function En({ children, style, bold, muted, small, center, selectable }: TProps) {
  const dark = useContext(Dark);
  return (
    <RNText selectable={selectable} style={[
      EN, s.en, { color: dark ? C.white : C.ink }, small && s.enSmall, bold && s.enBold,
      muted && { color: dark ? C.darkMuted : C.muted }, center && { textAlign: "center" }, style,
    ]}>{children}</RNText>
  );
}
/** English inside a Persian sentence. */
export const Mix = ({ children }: { children: string }) => <RNText style={{ fontFamily: "Inter" }}>{`\u2068${children}\u2069`}</RNText>;
/** For text the learner wrote: pick the direction from the letters. */
export const Any = (p: TProps & { children: string }) => (isLatin(p.children) ? <En {...p} /> : <T {...p} />);

const markStyle = (marks: Mark[], latin: boolean): StyleProp<TextStyle> => [
  marks.includes("b") && { fontFamily: latin ? "Inter-Bold" : "Vazirmatn-Bold" }, marks.includes("i") && { fontStyle: "italic" },
  marks.includes("u") && { textDecorationLine: "underline" }, !!markHighlight(marks) && { backgroundColor: markHighlight(marks), color: C.ink },
  !!markColor(marks) && { color: markColor(marks) },
];
/** Card text with its formatting and lists. */
export function Rich({ children, ...p }: TProps & { children: string }) {
  const latin = isLatin(plainText(children));
  const Base = latin ? En : T;
  const size = StyleSheet.flatten(p.style)?.fontSize ?? (p.small ? 15 : 17);
  const line = (runs: Run[]) => runs.map((r, i) => {
    const shift = r.marks.includes("sup") ? -size * 0.35 : r.marks.includes("sub") ? size * 0.2 : 0;
    const small = { fontSize: size * 0.7, lineHeight: size };
    // Phones have no raised text, so it is a small box of its own inside the line.
    return shift ? <View key={i} style={{ transform: [{ translateY: shift }] }}><Base {...p} style={[small, markStyle(r.marks, latin)]}>{r.text}</Base></View>
      : <RNText key={i} style={markStyle(r.marks, latin)}>{r.text}</RNText>;
  });
  const lines = richLines(children);
  if (!lines.some((l) => l.item !== undefined)) return <Base {...p}>{line(richRuns(children))}</Base>;
  return (
    <View style={{ alignSelf: p.center ? "center" : "stretch", maxWidth: "100%" }}>
      {lines.map((l, i) => l.item === undefined ? <Base key={i} {...p}>{line(l.runs)}</Base> : (
        <View key={i} style={{ flexDirection: "row", gap: 8, direction: latin ? "ltr" : "rtl" }}>
          <Base {...p} center={false}>{l.item === "•" ? "•" : `${latin ? l.item : fa(l.item)}.`}</Base>
          <View style={{ flexShrink: 1 }}><Base {...p} center={false}>{line(l.runs)}</Base></View>
        </View>
      ))}
    </View>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <T style={s.h1}>{children}</T>;
export const H2 = ({ children }: { children: ReactNode }) => <T style={s.h2}>{children}</T>;
export const Lead = ({ children }: { children: ReactNode }) => <T muted style={{ marginBottom: 8 }}>{children}</T>;
export const Label = ({ children }: { children: ReactNode }) => <T muted style={s.label}>{children}</T>;

/** The keyboard covers the home bar, so the space kept for that bar is not needed while typing. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const [show, hide] = Platform.OS === "ios" ? (["keyboardWillShow", "keyboardWillHide"] as const) : (["keyboardDidShow", "keyboardDidHide"] as const);
    const subs = [Keyboard.addListener(show, () => setOpen(true)), Keyboard.addListener(hide, () => setOpen(false))];
    return () => subs.forEach((x) => x.remove());
  }, []);
  return open;
}

export function Screen({ children, footer, back, dark = false, title, scrollRef }: {
  children: ReactNode; footer?: ReactNode; back?: boolean; dark?: boolean; title?: ReactNode; scrollRef?: Ref<ScrollViewInstance>;
}) {
  const inset = useSafeAreaInsets();
  const typing = useKeyboardOpen();
  return (
    <Dark.Provider value={dark}>
      <StatusBar style={dark ? "light" : "dark"} />
      {/* The footer sits right above the keyboard, so the main button is always in reach. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: dark ? C.ink : C.paper, direction: "rtl" }}>
        <View style={{ height: inset.top }} />
        {(back || title) && (
          <View style={[s.head, { borderBottomColor: dark ? C.darkLine : C.line }]}>
            {back && <Btn kind="quiet" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>بازگشت</Btn>}
            <View style={{ flex: 1 }}>{title}</View>
          </View>
        )}
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          contentContainerStyle={[s.body, !footer && { paddingBottom: 32 + (back ? inset.bottom : 0) }]}>
          {children}
        </ScrollView>
        {footer && (
          <View style={[s.footer, { paddingBottom: 12 + (back && !typing ? inset.bottom : 0), borderTopColor: dark ? C.darkLine : C.line, backgroundColor: dark ? C.ink : C.paper }]}>
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </Dark.Provider>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const dark = useContext(Dark);
  return <View style={[s.card, dark && { backgroundColor: C.darkCard, borderColor: C.darkLine }, style]}>{children}</View>;
}
/** A light card on a dark screen. */
export const LightCard = ({ children }: { children: ReactNode }) => <Dark.Provider value={false}><Card>{children}</Card></Dark.Provider>;
export const Row = ({ children, between, style }: { children: ReactNode; between?: boolean; style?: StyleProp<ViewStyle> }) => (
  <View style={[s.row, between && { justifyContent: "space-between" }, style]}>{children}</View>
);
export function Items({ children }: { children: ReactNode[] }) {
  const dark = useContext(Dark);
  return (
    <View>
      {children.map((c, i) => <View key={i} style={[s.item, i > 0 && { borderTopWidth: 1, borderTopColor: dark ? C.darkLine : C.line }]}>{c}</View>)}
    </View>
  );
}
export function Quote({ children }: { children: ReactNode }) {
  const dark = useContext(Dark);
  return <View style={[s.quote, dark && { backgroundColor: C.darkLine }]}>{children}</View>;
}
export const Notice = ({ children, ok }: { children: ReactNode; ok?: boolean }) => <View style={[s.notice, ok && { backgroundColor: "#E3F0E7" }]}><Dark.Provider value={false}><T small alert>{children}</T></Dark.Provider></View>;
export function Problem({ children }: { children: ReactNode }) {
  const dark = useContext(Dark);
  return children ? <T small alert bold style={{ color: dark ? C.warm : C.voiceDark }}>{children}</T> : null;
}
export const Tag = ({ children, tone }: { children: ReactNode; tone?: "ok" | "red" }) => (
  <View style={[s.tag, tone === "ok" && { backgroundColor: "#E3F0E7" }, tone === "red" && { backgroundColor: "#FBE6E0" }]}>
    <Dark.Provider value={false}>
      <T small style={{ fontSize: 14, lineHeight: 22, color: tone === "ok" ? C.ok : tone === "red" ? C.voiceDark : C.ink }}>{children}</T>
    </Dark.Provider>
  </View>
);

export function Btn({ children, onPress, kind = "main", disabled, danger, wide, live, label, Icon }: {
  children: ReactNode; onPress: () => void; kind?: "main" | "ghost" | "quiet"; disabled?: boolean; danger?: boolean; wide?: boolean;
  /** Recording or another live state. */
  live?: boolean; label?: string; Icon?: LucideIcon;
}) {
  const dark = useContext(Dark);
  const color = kind === "main" ? C.white : danger ? (dark ? C.warm : C.voiceDark) : dark ? C.white : C.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        s.btn, kind === "main" && { backgroundColor: C.voiceDark }, kind === "ghost" && { borderWidth: 2, borderColor: live ? C.voice : color },
        kind === "quiet" && { paddingHorizontal: 8 }, wide && { alignSelf: "stretch" }, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 },
      ]}>
      {Icon && <Icon size={20} color={color} />}
      <RNText style={[FA, s.btnText, { color, textAlign: "center" }, kind === "quiet" && { textDecorationLine: "underline" }]}>{children}</RNText>
    </Pressable>
  );
}
/**
 * When a step changes, a new button can appear where the old one was. This ignores
 * a tap that comes right after the change, so a double tap never presses the new button.
 */
export function useSettled(step: string) {
  const at = useRef(0);
  // Not the date: if the phone's clock is corrected back, the buttons would stop working.
  useEffect(() => void (at.current = performance.now()), [step]);
  return (fn: () => void) => () => void (performance.now() - at.current > 400 && fn());
}
export const Speak = ({ text, rate, children = "شنیدن", accent }: { text: string; rate?: number; children?: string; accent?: Parameters<typeof speak>[1] }) => (
  <Btn kind="quiet" Icon={Volume2} label={`${children}: ${text}`} onPress={() => speak(text, accent, rate)}>{children}</Btn>
);

/** Every field can be spoken into, except addresses and keys. The learner sees and corrects the text first. */
export function Field({ label, note, en, tall, voice, ...p }: TextInputProps & { label: string; note?: string; en?: boolean; tall?: boolean; voice?: VoiceLang[] }) {
  const dark = useContext(Dark);
  const [focus, setFocus] = useState(false);
  const [mic, setMic] = useState<MicState & { lang?: VoiceLang }>(QUIET);
  const langs = p.secureTextEntry ? [] : voice ?? [en ? "en" as const : "fa" as const];
  const old = p.value?.trim() ? `${p.value.trim()} ` : "";
  return (
    <View style={{ marginBottom: 16 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
      <TextInput accessibilityLabel={label} multiline={tall} placeholderTextColor={dark ? C.darkMuted : "#77736B"}
        {...(en ? { autoCorrect: false } : {})} {...p} editable={mic.state === "" && p.editable !== false} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[
          s.input, { flex: 1, minWidth: 0 }, en ? [EN, s.en] : [FA, FIELD_FA, s.text],
          { color: dark ? C.white : C.ink, backgroundColor: dark ? C.darkCard : C.white, borderColor: focus ? (dark ? C.white : C.ink) : dark ? "#77736B" : "#8B877E" },
          tall && { minHeight: 112, textAlignVertical: "top" },
        ]} />
      {langs.filter((l) => mic.state === "" || mic.lang === l).map((l) => (
        <View key={l} style={{ alignItems: "center" }}>
          <Mic lang={l} color={dark ? C.white : C.ink} onState={(x) => setMic({ ...x, lang: l })} onText={(t) => p.onChangeText?.((old + t).slice(0, p.maxLength ?? undefined))} />
          {langs.length > 1 && <T muted style={{ fontSize: 12, lineHeight: 16, marginTop: -8 }}>{l === "fa" ? "فارسی" : "EN"}</T>}
        </View>
      ))}
      </View>
      {mic.state !== "" && <T muted small alert>{mic.state === "on" ? "ضبط می‌شود. بعد از پایان، هوش مصنوعی آن را متن می‌کند." : "در حال نوشتن حرف تو…"}</T>}
      <Problem>{mic.error}</Problem>
      {note && <T muted small>{note}</T>}
    </View>
  );
}

/** The frame of a field with its name and small buttons on top. */
export function Boxed({ label, side, focus, children }: { label: string; side?: ReactNode; focus: boolean; children: ReactNode }) {
  return (
    <View style={[s.richField, focus && { borderColor: C.ink }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36 }}>
        <T muted style={[s.label, { flex: 1, marginBottom: 0 }]}>{label}</T>
        {side}
      </View>
      {children}
    </View>
  );
}
/** The same frame around plain text. */
export function BoxField({ label, en, side, ...p }: TextInputProps & { label: string; en?: boolean; side?: ReactNode }) {
  const [focus, setFocus] = useState(false);
  return (
    <Boxed label={label} side={side} focus={focus}>
      <TextInput accessibilityLabel={label} multiline scrollEnabled={false} placeholderTextColor="#77736B" {...(en ? { autoCorrect: false } : {})} {...p}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[en ? [EN, s.en] : [FA, FIELD_FA, s.text], { color: C.ink, padding: 0, minHeight: 36, textAlignVertical: "top" }]} />
    </Boxed>
  );
}
/** Plays the sound of a card. */
export function SoundBtn({ data }: { data: string }) {
  const [on, setOn] = useState(false);
  const [fail, setFail] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return (
    <View>
      <Btn kind="ghost" Icon={on ? Square : Volume2} onPress={async () => {
        if (on) return stop.current?.();
        setOn(true);
        setFail(false);
        stop.current = await playSound(data, (ok) => { stop.current = null; setOn(false); setFail(!ok); });
      }}>{on ? "توقف صدا" : "پخش صدا"}</Btn>
      {fail && <Problem>این صدا روی این گوشی پخش نشد.</Problem>}
    </View>
  );
}

/** One line that opens a list to choose from. For choices that are made once and kept. */
export function Choose<V extends string>({ label, value, options, onChange }: {
  label: string; value: V; options: { v: V; t: string; note?: string }[]; onChange: (v: V) => void;
}) {
  const [open, setOpen] = useState(false);
  const inset = useSafeAreaInsets();
  const close = () => setOpen(false);
  const now = options.find((o) => o.v === value)?.t ?? "";
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${now}`} aria-expanded={open} onPress={() => { Keyboard.dismiss(); setOpen(true); }}
        style={({ pressed }) => [s.choose, pressed && { backgroundColor: C.line }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T muted style={{ fontSize: 12, lineHeight: 18 }}>{label}</T>
          <RNText numberOfLines={1} style={[FA, s.text, s.bold, { fontSize: 15, lineHeight: 24, color: C.ink }]}>{now}</RNText>
        </View>
        <ChevronDown size={18} color={C.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable accessibilityRole="button" accessibilityLabel="بستن" onPress={close} style={{ flex: 1, backgroundColor: "rgba(8,8,8,0.5)" }} />
        <View style={[s.sheet, { paddingBottom: 16 + inset.bottom }]}>
          <T bold style={{ paddingHorizontal: 16, marginBottom: 4 }}>{label}</T>
          <ScrollView accessibilityRole="radiogroup">
            {options.map((o) => (
              <Pressable key={o.v} accessibilityRole="radio" accessibilityLabel={o.t} accessibilityState={{ checked: o.v === value }} onPress={() => { close(); onChange(o.v); }}
                style={({ pressed }) => [s.fold, { borderTopWidth: 1, borderTopColor: C.line }, pressed && { backgroundColor: C.paper }]}>
                <View style={{ flex: 1 }}><T bold={o.v === value}>{o.t}</T>{!!o.note && <T muted small>{o.note}</T>}</View>
                {o.v === value && <CheckIcon size={20} color={C.ink} />}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

/** Choose one from a short list. */
export function Pick<V extends string | number>({ label, value, options, onChange }: {
  label: string; value: V | null; options: { v: V; t: string; disabled?: boolean }[]; onChange: (v: V) => void;
}) {
  return (
    <View style={{ marginBottom: 16 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Label>{label}</Label>
      <Row>
        {options.map((o) => {
          const on = o.v === value;
          return (
            <Pressable key={o.v} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!o.disabled }} disabled={o.disabled}
              onPress={() => onChange(o.v)} style={[s.chip, on && { backgroundColor: C.ink, borderColor: C.ink }, o.disabled && { opacity: 0.4 }]}>
              <T small style={{ color: on ? C.white : C.ink }}>{o.t}</T>
            </Pressable>
          );
        })}
      </Row>
    </View>
  );
}
/** Pick one filter, with counts. Empty ones are left out, so no tap ends in an empty list. */
export function Chips<V extends string>({ label, value, options, onChange }: {
  label: string; value: V; options: { v: V; t: string; n?: number }[]; onChange: (v: V) => void;
}) {
  const [all, setAll] = useState(false);
  const list = options.filter((o) => o.n !== 0 || o.v === value);
  if (list.length < 2) return null;
  // Thirty topics would fill the screen, so the first few are shown with a way to see the rest.
  const few = all || list.length <= 7 ? list : list.filter((o, i) => i < 6 || o.v === value);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Row>
        {few.map((o) => {
          const on = o.v === value;
          return (
            <Pressable key={o.v} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.v)}
              style={[s.chip, on && { backgroundColor: C.ink, borderColor: C.ink }]}>
              <T small style={{ color: on ? C.white : C.ink }}>{o.t}{o.n !== undefined ? ` ${fa(o.n)}` : ""}</T>
            </Pressable>
          );
        })}
        {few.length < list.length && <Btn kind="quiet" onPress={() => setAll(true)}>{fa(list.length - few.length)} تای دیگر</Btn>}
      </Row>
    </View>
  );
}

/** Short rows. Only a few are drawn at once, however long the list is. */
export function Rows({ children, total, shown, onMore }: { children: ReactNode; total: number; shown: number; onMore: () => void }) {
  if (total === 0) return null;
  return (
    <>
      <Card style={{ padding: 0, overflow: "hidden" }}>{children}</Card>
      {total > shown && (
        <View>
          <Btn kind="ghost" onPress={onMore}>{fa(Math.min(ROWS, total - shown))} مورد دیگر</Btn>
          <T muted small center>{fa(shown)} از {fa(total)}</T>
        </View>
      )}
    </>
  );
}
/** One row that opens in place. */
export function Fold({ title, note, tag, tone, open, onToggle, children }: {
  title: string; note?: string; tag?: string; tone?: "ok" | "red"; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  const en = isLatin(title);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.line, marginTop: -1 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} aria-expanded={open} onPress={onToggle}
        style={({ pressed }) => [s.fold, pressed && { backgroundColor: C.paper }]}>
        <View style={{ flex: 1 }}>
          <RNText numberOfLines={1} style={[en ? [EN, s.en, s.enBold, { textAlign: "right" }] : [FA, s.text, s.bold], { color: C.ink }]}>{title}</RNText>
          {!!note && <RNText numberOfLines={1} style={[isLatin(note) ? [EN, s.en, s.enSmall, { textAlign: "right" }] : [FA, s.text, s.small], { color: C.muted }]}>{note}</RNText>}
        </View>
        {!!tag && <Tag tone={tone}>{tag}</Tag>}
        <View style={open && { transform: [{ rotate: "180deg" }] }}><ChevronDown size={20} color={C.muted} /></View>
      </Pressable>
      {open && <Rise><View style={{ padding: 16, paddingTop: 4, gap: 8 }}>{children}</View></Rise>}
    </View>
  );
}
/** A row that opens another screen. */
export const LinkRow = ({ title, note, Icon, onPress }: { title: string; note: string; Icon: LucideIcon; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({ pressed }) => [s.fold, { minHeight: 72, borderTopWidth: 1, borderTopColor: C.line, marginTop: -1 }, pressed && { backgroundColor: C.paper }]}>
    <View style={s.badge}><Icon size={20} color={C.ink} /></View>
    <View style={{ flex: 1 }}><T bold>{title}</T><T muted small>{note}</T></View>
  </Pressable>
);
/** Something the learner needs only now and then. Closed at first. */
export function Extra({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Card style={{ padding: 0, overflow: "hidden" }}><Fold title={title} open={open} onToggle={() => setOpen(!open)}>{children}</Fold></Card>;
}

export const Check = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => onChange(!on)} style={[s.row, { minHeight: 48, flexShrink: 1 }]}>
    <View style={[s.box, on && { backgroundColor: C.ink }]}>{on && <RNText style={{ color: C.white, fontSize: 16, lineHeight: 20 }}>✓</RNText>}</View>
    <View style={{ flexShrink: 1 }}>{children}</View>
  </Pressable>
);

const s = StyleSheet.create({
  text: { fontFamily: "Vazirmatn", fontSize: 17, lineHeight: 30 },
  small: { fontSize: 15, lineHeight: 26 },
  bold: { fontFamily: "Vazirmatn-Bold" },
  en: { fontFamily: "Inter", fontSize: 17, lineHeight: 26 },
  enSmall: { fontSize: 15, lineHeight: 22 },
  enBold: { fontFamily: "Inter-Bold" },
  h1: { fontFamily: "Vazirmatn-ExtraBold", fontSize: 28, lineHeight: 44, marginBottom: 4 },
  h2: { fontFamily: "Vazirmatn-ExtraBold", fontSize: 20, lineHeight: 34, marginBottom: 4 },
  label: { fontFamily: "Vazirmatn-SemiBold", fontSize: 14, lineHeight: 24, marginBottom: 4 },
  body: { padding: 16, gap: 16 },
  head: { minHeight: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, gap: 8 },
  card: { backgroundColor: C.white, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  item: { paddingVertical: 12 },
  quote: { backgroundColor: C.paper, borderRadius: 8, padding: 12, marginVertical: 4 },
  notice: { backgroundColor: "#FBE6E0", borderRadius: 8, padding: 12 },
  tag: { backgroundColor: "#ECE9E2", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  btn: { flexDirection: "row", gap: 8, minHeight: 48, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 8, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: "Vazirmatn-Bold", fontSize: 16, lineHeight: 28 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  chip: { minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "#8B877E", borderRadius: 12, paddingHorizontal: 12, backgroundColor: C.white },
  richField: { borderWidth: 1, borderColor: "#B9B5AC", borderRadius: 12, backgroundColor: C.white, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8 },
  choose: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#B9B5AC", borderRadius: 12, backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 4 },
  sheet: { direction: "rtl", maxHeight: "70%", backgroundColor: C.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 16 },
  fold: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  badge: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.paper, alignItems: "center", justifyContent: "center" },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: C.ink, alignItems: "center", justifyContent: "center" },
});
