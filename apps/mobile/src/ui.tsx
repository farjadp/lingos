import { router } from "expo-router";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type ScrollViewInstance, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { speak } from "./lib/device";

export const C = {
  voice: "#FC2A00", voiceDark: "#BD2300", ink: "#080808", paper: "#F6F5F2", white: "#FFFFFF",
  muted: "#5F5D58", line: "#E2DFD8", ok: "#1D6B3A", darkMuted: "#B9B5AC", darkLine: "#34322E", darkCard: "#1B1A18", warm: "#FF9A85",
};
const Dark = createContext(false);
const web = Platform.OS === "web";

// Each text sets its own direction, so an English sentence never takes the order of the Persian screen.
// Phones turn "left" into "right" inside a right-to-left text. The browser build does not.
const FA: TextStyle = { direction: "rtl", writingDirection: "rtl", textAlign: web ? "right" : "left" };
const EN: TextStyle = { direction: "ltr", writingDirection: "ltr", textAlign: "left" };

type TProps = { children: ReactNode; style?: StyleProp<TextStyle>; bold?: boolean; muted?: boolean; small?: boolean; center?: boolean; alert?: boolean };
export function T({ children, style, bold, muted, small, center, alert }: TProps) {
  const dark = useContext(Dark);
  return (
    <RNText accessibilityLiveRegion={alert ? "polite" : undefined} style={[
      FA, s.text, { color: dark ? C.white : C.ink }, small && s.small, bold && s.bold,
      muted && { color: dark ? C.darkMuted : C.muted }, center && { textAlign: "center" }, style,
    ]}>{children}</RNText>
  );
}
export function En({ children, style, bold, muted, small, center }: TProps) {
  const dark = useContext(Dark);
  return (
    <RNText style={[
      EN, s.en, { color: dark ? C.white : C.ink }, small && s.enSmall, bold && s.enBold,
      muted && { color: dark ? C.darkMuted : C.muted }, center && { textAlign: "center" }, style,
    ]}>{children}</RNText>
  );
}
/** English inside a Persian sentence. */
export const Mix = ({ children }: { children: string }) => <RNText style={{ fontFamily: "Inter" }}>{`\u2068${children}\u2069`}</RNText>;
const isLatin = (t: string) => /^[\x00-\x7F\u00C0-\u02FF\u2010-\u2027…]+$/.test(t);
/** For text the learner wrote: pick the direction from the letters. */
export const Any = (p: TProps & { children: string }) => (isLatin(p.children) ? <En {...p} /> : <T {...p} />);

export const H1 = ({ children }: { children: ReactNode }) => <T style={s.h1}>{children}</T>;
export const H2 = ({ children }: { children: ReactNode }) => <T style={s.h2}>{children}</T>;
export const Lead = ({ children }: { children: ReactNode }) => <T muted style={{ marginBottom: 8 }}>{children}</T>;
export const Label = ({ children }: { children: ReactNode }) => <T muted style={s.label}>{children}</T>;

export function Screen({ children, footer, back, dark = false, title, scrollRef }: {
  children: ReactNode; footer?: ReactNode; back?: boolean; dark?: boolean; title?: ReactNode; scrollRef?: Ref<ScrollViewInstance>;
}) {
  const inset = useSafeAreaInsets();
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
          <View style={[s.footer, { paddingBottom: 12 + (back ? inset.bottom : 0), borderTopColor: dark ? C.darkLine : C.line, backgroundColor: dark ? C.ink : C.paper }]}>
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

export function Btn({ children, onPress, kind = "main", disabled, danger, wide, live, label }: {
  children: ReactNode; onPress: () => void; kind?: "main" | "ghost" | "quiet"; disabled?: boolean; danger?: boolean; wide?: boolean;
  /** Recording or another live state. */
  live?: boolean; label?: string;
}) {
  const dark = useContext(Dark);
  const color = kind === "main" ? C.white : danger ? (dark ? C.warm : C.voiceDark) : dark ? C.white : C.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        s.btn, kind === "main" && { backgroundColor: C.voiceDark }, kind === "ghost" && { borderWidth: 2, borderColor: live ? C.voice : color },
        kind === "quiet" && { paddingHorizontal: 8 }, wide && { alignSelf: "stretch" }, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 },
      ]}>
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
  useEffect(() => void (at.current = Date.now()), [step]);
  return (fn: () => void) => () => void (Date.now() - at.current > 400 && fn());
}
export const Speak = ({ text, rate, children = "شنیدن", accent }: { text: string; rate?: number; children?: string; accent?: Parameters<typeof speak>[1] }) => (
  <Btn kind="quiet" label={`${children}: ${text}`} onPress={() => speak(text, accent, rate)}>{children}</Btn>
);

export function Field({ label, note, en, tall, ...p }: TextInputProps & { label: string; note?: string; en?: boolean; tall?: boolean }) {
  const dark = useContext(Dark);
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ marginBottom: 16 }}>
      <Label>{label}</Label>
      <TextInput accessibilityLabel={label} multiline={tall} placeholderTextColor={dark ? C.darkMuted : "#77736B"}
        {...(en ? { autoCorrect: false } : {})} {...p} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[
          s.input, en ? [EN, s.en] : [{ direction: "rtl", writingDirection: "rtl" }, s.text],
          { color: dark ? C.white : C.ink, backgroundColor: dark ? C.darkCard : C.white, borderColor: focus ? (dark ? C.white : C.ink) : dark ? "#77736B" : "#8B877E" },
          tall && { minHeight: 112, textAlignVertical: "top" },
        ]} />
      {note && <T muted small>{note}</T>}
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
  btn: { minHeight: 48, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 8, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: "Vazirmatn-Bold", fontSize: 16, lineHeight: 28 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  chip: { minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "#8B877E", borderRadius: 12, paddingHorizontal: 12, backgroundColor: C.white },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: C.ink, alignItems: "center", justifyContent: "center" },
});
