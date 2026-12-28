"use client";

import { richFromDom, richHtml, richWatch } from "@lingos/core";
import { useEffect, useRef } from "react";

/** A card field that shows its formatting while you type. The work itself is in `@lingos/core`, shared with the phone. */
export default function RichInput({ id, labelledBy, value, onChange, onFocus, onFile, readOnly }: {
  id: string; labelledBy: string; value: string; onChange: (v: string) => void; onFocus: () => void; onFile: (f: File) => void; readOnly?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const file = useRef(onFile);
  useEffect(() => void (file.current = onFile));
  useEffect(() => {
    // Writing the field again while the learner types would move the cursor.
    if (!box.current || shown.current === value) return;
    shown.current = value;
    box.current.innerHTML = richHtml(value);
  }, [value]);
  useEffect(() => richWatch(box.current!, (f) => file.current(f)), []);
  return (
    <div ref={box} id={id} className="richbox rich" role="textbox" aria-multiline aria-labelledby={labelledBy} dir="auto" tabIndex={0}
      contentEditable={!readOnly} suppressContentEditableWarning onFocus={onFocus}
      onInput={(e) => {
        const el = e.currentTarget;
        const text = richFromDom(el);
        // An empty list has no text yet, but its first bullet must stay.
        if (!text.trim() && !el.querySelector("li")) el.innerHTML = "";
        shown.current = text;
        onChange(text);
      }} />
  );
}
