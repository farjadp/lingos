"use dom";

import { richAct, richFromDom, richHtml, richState, richWatch, type RichAction, type RichState } from "@lingos/core";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Vazirmatn_400Regular } from "@expo-google-fonts/vazirmatn/400Regular";
import { Vazirmatn_700Bold } from "@expo-google-fonts/vazirmatn/700Bold";
import { useDOMImperativeHandle, type DOMImperativeFactory, type DOMProps } from "expo/dom";
import { useFonts } from "expo-font";
import { useEffect, useRef, type Ref } from "react";

export interface RichRef extends DOMImperativeFactory { act: DOMImperativeFactory[string] }
export interface RichProps {
  ref?: Ref<RichRef>; dom?: DOMProps; label: string; value: string;
  /** Goes up when the app itself changes the text. Typed text is never written back, so the cursor stays. */
  rev: number;
  en?: boolean; readOnly?: boolean;
  onText: (text: string) => Promise<void>; onMarks: (on: RichState) => Promise<void>; onEnter: () => Promise<void>;
  onHeight: (height: number) => Promise<void>; onCaret: (y: number) => Promise<void>; onMiss: () => Promise<void>;
}

const CSS = `
body { margin: 0; }
.richdom { flex: none; width: 100%; box-sizing: border-box; outline: none; min-height: 40px; font: 17px/30px Inter, Vazirmatn, sans-serif; font-synthesis: style; color: #080808; text-align: start; white-space: pre-wrap; overflow-wrap: anywhere; -webkit-user-select: text; user-select: text; caret-color: #080808; }
.richdom b { font-family: Inter-Bold, Vazirmatn-Bold, sans-serif; }
.richdom sup, .richdom sub { line-height: 0; }
.richdom ul, .richdom ol { margin: 0; padding: 0; padding-inline-start: 28px; }
.richdom ol:dir(rtl) { list-style-type: persian; }
`;

/** One side of a card, in a small web view: a phone's own text field cannot show formatting while you type. It works without a network. */
export default function RichDom({ ref, label, value, rev, en, readOnly, onText, onMarks, onEnter, onHeight, onCaret, onMiss }: RichProps) {
  useFonts({ Vazirmatn: Vazirmatn_400Regular, "Vazirmatn-Bold": Vazirmatn_700Bold, Inter: Inter_400Regular, "Inter-Bold": Inter_700Bold });
  const box = useRef<HTMLDivElement>(null);
  const at = useRef(-1);
  const shown = useRef("");
  const typed = useRef(false);
  const call = useRef({ onText, onMarks, onHeight, onCaret, onMiss });
  useEffect(() => void (call.current = { onText, onMarks, onHeight, onCaret, onMiss }));

  const direct = (text: string) => { box.current!.dir = text.trim() ? "auto" : en ? "ltr" : "rtl"; };
  useEffect(() => {
    // A page can load with the text it first had and get the newest one right after. Once the learner types, theirs stays.
    if (at.current === rev && (typed.current || shown.current === value)) return;
    at.current = rev;
    shown.current = value;
    typed.current = false;
    box.current!.innerHTML = richHtml(value);
    direct(value);
  });
  useEffect(() => {
    const el = box.current!;
    const look = () => {
      if (document.activeElement !== el) return;
      call.current.onMarks(richState());
      const s = getSelection();
      const r = s?.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null;
      if (r?.height) call.current.onCaret(Math.round(r.bottom - el.getBoundingClientRect().top));
    };
    const size = new ResizeObserver(() => call.current.onHeight(Math.ceil(el.getBoundingClientRect().height)));
    size.observe(el);
    document.addEventListener("selectionchange", look);
    const off = richWatch(el, () => {});
    return () => { off(); size.disconnect(); document.removeEventListener("selectionchange", look); };
  }, []);

  useDOMImperativeHandle(ref as Ref<RichRef>, () => ({
    act: (action) => {
      if (!richAct(box.current!, action as RichAction)) call.current.onMiss();
      // The marks on the buttons belong to the field that has the cursor now.
      if (action !== "blur") call.current.onMarks(richState());
    },
  }), []);

  return (
    <>
      <style>{CSS}</style>
      <div ref={box} className="richdom" role="textbox" aria-multiline aria-label={label} tabIndex={0} contentEditable={!readOnly} suppressContentEditableWarning
        spellCheck={!en} autoCorrect={en ? "off" : "on"} autoCapitalize={en ? "none" : "sentences"} onFocus={() => onEnter()}
        onInput={(e) => {
          const el = e.currentTarget;
          const text = richFromDom(el);
          typed.current = true;
          // An empty list has no text yet, but its first bullet must stay.
          if (!text.trim() && !el.querySelector("li")) el.innerHTML = "";
          direct(text);
          onText(text);
        }} />
    </>
  );
}
