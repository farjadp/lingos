"use client";

import { richRuns, runsToText, type Mark, type Run } from "@lingos/core";
import { useEffect, useRef } from "react";

export const HIGHLIGHT = "#ffe58a";
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
const toHtml = (text: string) => richRuns(text).map((r) => {
  let t = escape(r.text);
  for (const m of r.marks) t = m === "h" ? `<span style="background-color:${HIGHLIGHT}">${t}</span>` : `<${m}>${t}</${m}>`;
  return t;
}).join("");

/** Read the field back as marked text. Only our four marks survive, whatever the browser put in. */
function toText(root: HTMLElement): string {
  const runs: Run[] = [];
  const add = (text: string, marks: Mark[]) => runs.push({ text, marks });
  const walk = (node: Node, marks: Mark[]) => {
    node.childNodes.forEach((n) => {
      if (n instanceof Text) return add(n.data.replace(/\u00a0/g, " "), marks);
      if (!(n instanceof HTMLElement)) return;
      if (n.tagName === "BR") {
        // Browsers keep an empty line break at the end so that the last line can be seen.
        if (n.nextSibling || n.parentElement !== root) add("\n", marks);
        return;
      }
      const on = new Set(marks);
      const put = (m: Mark, yes: boolean) => void (yes ? on.add(m) : on.delete(m));
      if (/^(B|STRONG)$/.test(n.tagName)) on.add("b");
      if (/^(I|EM)$/.test(n.tagName)) on.add("i");
      if (n.tagName === "U") on.add("u");
      if (n.style.fontWeight) put("b", /bold|[6-9]00/.test(n.style.fontWeight));
      if (n.style.fontStyle) put("i", n.style.fontStyle === "italic");
      if (n.style.backgroundColor) put("h", !/transparent|, 0\)/.test(n.style.backgroundColor));
      if (n.tagName === "DIV" && runs.length) add("\n", marks);
      walk(n, (["b", "i", "u", "h"] as const).filter((m) => on.has(m)));
    });
  };
  walk(root, []);
  return runsToText(runs);
}

/** A field that shows bold, italic, underline and highlight while you type. Paste brings text or a picture, never page styles. */
export default function RichInput({ id, labelledBy, value, onChange, onFocus, onImage, readOnly }: {
  id: string; labelledBy: string; value: string; onChange: (v: string) => void; onFocus: () => void; onImage: (f: File) => void; readOnly?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    // Writing the field again while the learner types would move the cursor.
    if (!box.current || shown.current === value) return;
    shown.current = value;
    box.current.innerHTML = toHtml(value);
  }, [value]);
  return (
    <div ref={box} id={id} className="richbox rich" role="textbox" aria-multiline aria-labelledby={labelledBy} dir="auto" tabIndex={0}
      contentEditable={!readOnly} suppressContentEditableWarning onFocus={onFocus}
      onInput={(e) => {
        const el = e.currentTarget;
        const text = toText(el);
        if (!text.trim()) el.innerHTML = "";
        shown.current = text;
        onChange(text);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
        e.preventDefault();
        document.execCommand("insertLineBreak");
      }}
      onPaste={(e) => {
        e.preventDefault();
        const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
        if (file) onImage(file);
        else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }} />
  );
}

export const COMMAND: Record<Mark, string> = { b: "bold", i: "italic", u: "underline", h: "hiliteColor" };
export function markOn(m: Mark): boolean {
  if (m !== "h") return document.queryCommandState(COMMAND[m]);
  const n = getSelection()?.anchorNode;
  const el = n instanceof Element ? n : n?.parentElement;
  const bg = el?.closest<HTMLElement>("[style*=background]")?.style.backgroundColor;
  return !!bg && !/transparent|, 0\)/.test(bg);
}
/** Acts on the selected text, so the buttons must not take the focus away. */
export function toggleMark(m: Mark) {
  document.execCommand("styleWithCSS", false, m === "h" ? "true" : "false");
  document.execCommand(COMMAND[m], false, m === "h" ? (markOn("h") ? "transparent" : HIGHLIGHT) : undefined);
}
