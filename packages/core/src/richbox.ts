import { richLines, runsToText, type Mark, type Run } from "./cardtext";
import { fa } from "./format";

/**
 * The card editor itself, without a framework: the web app and the phone's web view run the same code.
 * It turns marked text into HTML and back. Only our own marks survive, whatever a browser or a paste puts in.
 */
export const HIGHLIGHTS: { mark: Mark; name: string; hex: string }[] = [
  { mark: "h", name: "زرد", hex: "#ffe58a" }, { mark: "hg", name: "سبز", hex: "#bfe8cc" }, { mark: "hb", name: "آبی", hex: "#c4dcfa" }, { mark: "hp", name: "صورتی", hex: "#fbcfe0" },
];
export const COLORS: { mark: Mark; name: string; hex: string }[] = [
  { mark: "cr", name: "قرمز", hex: "#bd2300" }, { mark: "cg", name: "سبز", hex: "#1d6b3a" }, { mark: "cb", name: "آبی", hex: "#1d4ed8" }, { mark: "co", name: "قهوه‌ای", hex: "#8a5200" },
];
const INK = "#080808";
export const markColor = (marks: Mark[]) => COLORS.find((c) => marks.includes(c.mark))?.hex;
export const markHighlight = (marks: Mark[]) => HIGHLIGHTS.find((c) => marks.includes(c.mark))?.hex;

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const named = (list: typeof COLORS, css: string) => list.find((c) => c.hex === css.toLowerCase() || rgb(c.hex) === css)?.mark;
const TAG: Partial<Record<Mark, string>> = { b: "b", i: "i", u: "u", sup: "sup", sub: "sub" };
const TAG_MARK: Record<string, Mark> = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u", SUP: "sup", SUB: "sub" };

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const runHtml = (r: Run) => {
  let t = escape(r.text);
  const color = markColor(r.marks);
  const back = markHighlight(r.marks);
  if (color || back) t = `<span style="${color ? `color:${color};` : ""}${back ? `background-color:${back}` : ""}">${t}</span>`;
  for (const m of r.marks) if (TAG[m]) t = `<${TAG[m]}>${t}</${TAG[m]}>`;
  return t;
};

export function richHtml(text: string): string {
  let out = "";
  let list = "";
  richLines(text).forEach((l, i, all) => {
    const kind = l.item === undefined ? "" : l.item === "•" ? "ul" : "ol";
    if (list && kind !== list) out += `</${list}>`;
    if (kind && kind !== list) out += kind === "ol" ? `<ol start="${l.item}">` : "<ul>";
    const body = l.runs.map(runHtml).join("");
    const next = all[i + 1];
    // A break before a list is not an empty line of its own, so an empty line there needs two.
    out += kind ? `<li>${body}</li>` : body + (next ? (next.item === undefined || !body ? "<br>" : "") : "");
    list = kind;
  });
  return list ? `${out}</${list}>` : out;
}

const BLOCK = /^(DIV|P|UL|OL|LI)$/;
const isBlock = (n: Node | null) => n instanceof HTMLElement && BLOCK.test(n.tagName);

const endsLine = (n: Node, root: Node): boolean =>
  n === root ? true : n.nextSibling ? isBlock(n.nextSibling) : isBlock(n.parentNode) || endsLine(n.parentNode!, root);

/** Read the field back as marked text. */
export function richFromDom(root: HTMLElement): string {
  const runs: Run[] = [];
  let line = false; // a new block has started
  let prefix = "";
  const add = (text: string, marks: Mark[]) => {
    if (line && runs.length) runs.push({ text: "\n", marks: [] });
    line = false;
    if (prefix) runs.push({ text: prefix, marks: [] });
    prefix = "";
    runs.push({ text, marks });
  };
  const walk = (node: Node, marks: Mark[]) => {
    let n = node instanceof HTMLOListElement ? node.start : 0;
    // Persian text gets Persian numbers.
    const persian = n && /[\u0600-\u06FF]/.test(node.textContent ?? "");
    node.childNodes.forEach((c) => {
      if (c instanceof Text) {
        const text = c.data.replace(/\u00a0/g, " ").replace(/\u200b/g, "");
        // The last break before a block only ends the line that is there already.
        const tail = text.endsWith("\n") && endsLine(c, root) ? text.slice(0, -1) : text;
        return void (text && add(tail, marks));
      }
      if (!(c instanceof HTMLElement)) return;
      if (c.tagName === "BR") {
        // Browsers keep a break at the end of a block so that its last line can be seen.
        if (c.nextSibling && !isBlock(c.nextSibling)) add("\n", marks);
        else if (!c.previousSibling && node !== root && !prefix) add("", marks);
        else if (c.nextSibling && (isBlock(c.previousSibling) || c.previousSibling?.nodeName === "BR")) add("", marks);
        return;
      }
      let on = new Set(marks);
      const only = (list: typeof COLORS, m?: Mark) => { on = new Set([...on].filter((x) => !list.some((y) => y.mark === x))); if (m) on.add(m); };
      const put = (m: Mark, yes: boolean) => void (yes ? on.add(m) : on.delete(m));
      if (TAG_MARK[c.tagName]) on.add(TAG_MARK[c.tagName]);
      if (c.style.fontWeight) put("b", /bold|[6-9]00/.test(c.style.fontWeight));
      if (c.style.fontStyle) put("i", c.style.fontStyle === "italic");
      if (c.style.verticalAlign) { put("sup", c.style.verticalAlign === "super"); put("sub", c.style.verticalAlign === "sub"); }
      const color = c.style.color || c.getAttribute("color");
      if (color) only(COLORS, named(COLORS, color));
      if (c.style.backgroundColor) only(HIGHLIGHTS, named(HIGHLIGHTS, c.style.backgroundColor));
      const block = isBlock(c);
      if (block) line = true;
      if (c.tagName === "LI") prefix = n ? `${persian ? fa(n++) : n++}. ` : "• ";
      walk(c, [...on]);
      if (c.tagName === "LI") prefix = "";
      if (block) line = true;
    });
  };
  walk(root, []);
  return runsToText(runs);
}

export type RichAction = Mark | "color" | "highlight" | "ul" | "ol" | "clean" | "blank" | "focus" | "blur";
export type RichState = (Mark | "ul" | "ol")[];
const COMMAND: Partial<Record<RichAction, string>> = {
  b: "bold", i: "italic", u: "underline", sup: "superscript", sub: "subscript", ul: "insertUnorderedList", ol: "insertOrderedList",
};

/** What the cursor stands in, for the pressed look of the buttons. */
export function richState(): RichState {
  const on = (Object.keys(COMMAND) as (keyof typeof COMMAND)[]).filter((k) => document.queryCommandState(COMMAND[k]!)) as RichState;
  const n = getSelection()?.anchorNode;
  const el = n instanceof HTMLElement ? n : n?.parentElement;
  const color = named(COLORS, String(document.queryCommandValue("foreColor")));
  const back = named(HIGHLIGHTS, el?.closest<HTMLElement>("[style*=background]")?.style.backgroundColor ?? "");
  return [...on, ...(color ? [color] : []), ...(back ? [back] : [])];
}

const css = (on: boolean) => document.execCommand("styleWithCSS", false, String(on));
const ranges = new WeakMap<HTMLElement, Range>();
/** Acts on the selected text, or on what is typed next. "color" and "highlight" alone take the colour away. False: a blank needs a selection. */
export function richAct(box: HTMLElement, action: RichAction): boolean {
  if (action === "blur") {
    box.blur();
    return true;
  }
  if (document.activeElement !== box) {
    // A button outside the field took the focus. The chosen words must stay chosen.
    const was = ranges.get(box);
    box.focus();
    if (was && action !== "focus") {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(was);
    }
  }
  if (action === "focus") return true;
  if (action === "blank") {
    const part = getSelection()?.toString() ?? "";
    if (!part.trim()) return false;
    return document.execCommand("insertText", false, part.replace(/^(\s*)([\s\S]*?)(\s*)$/, "$1{{$2}}$3"));
  }
  if (action === "clean") {
    // Nothing selected: the whole field.
    if (getSelection()?.isCollapsed) getSelection()?.selectAllChildren(box);
    document.execCommand("removeFormat");
    for (const l of ["ul", "ol"] as const) if (document.queryCommandState(COMMAND[l]!)) document.execCommand(COMMAND[l]!);
    getSelection()?.collapseToEnd();
    return true;
  }
  const color = COLORS.find((c) => c.mark === action);
  const back = HIGHLIGHTS.find((c) => c.mark === action);
  css(!COMMAND[action]);
  if (COMMAND[action]) document.execCommand(COMMAND[action]!);
  else if (color || action === "color") document.execCommand("foreColor", false, color?.hex ?? INK);
  else document.execCommand("hiliteColor", false, back?.hex ?? "transparent");
  css(false);
  return true;
}

/** Enter makes a new line, or a new item inside a list. Paste brings text or a file, never page styles. */
export function richWatch(box: HTMLElement, onFile: (f: File) => void): () => void {
  const key = (e: KeyboardEvent) => {
    const at = getSelection()?.anchorNode;
    const el = at instanceof HTMLElement ? at : at?.parentElement;
    if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.isComposing || el?.closest("li")) return;
    e.preventDefault();
    document.execCommand("insertLineBreak");
  };
  const paste = (e: ClipboardEvent) => {
    e.preventDefault();
    const file = Array.from(e.clipboardData?.files ?? []).find((f) => /^(image|audio)\//.test(f.type));
    if (file) onFile(file);
    else document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
  };
  const select = () => {
    const s = getSelection();
    if (s?.rangeCount && document.activeElement === box && box.contains(s.anchorNode)) ranges.set(box, s.getRangeAt(0).cloneRange());
  };
  document.addEventListener("selectionchange", select);
  box.addEventListener("keydown", key);
  box.addEventListener("paste", paste);
  return () => { document.removeEventListener("selectionchange", select); box.removeEventListener("keydown", key); box.removeEventListener("paste", paste); };
}
