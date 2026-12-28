import {
  ACCENT_FA, CORRECTION_FA, FORMALITY_FA, FREQUENCY_FA, type ContentKind,
} from "@lingos/core";

export type Field = {
  name: string;
  label: string;
  /** Text is English, so it is typed left to right. */
  en?: boolean;
  help?: string;
  optional?: boolean;
} & (
  | { type: "text" | "area" | "check" | "lines" }
  | { type: "select"; options: Record<string, string> }
  | { type: "group"; fields: Field[] }
  | { type: "list"; fields: Field[]; one: string; ids?: boolean }
);

const POS = {
  noun: "اسم · noun", verb: "فعل · verb", "phrasal verb": "فعل دوکلمه‌ای · phrasal verb",
  adjective: "صفت · adjective", adverb: "قید · adverb", phrase: "عبارت · phrase", other: "دیگر · other",
};

export const FIELDS: Record<ContentKind, Field[]> = {
  situation: [
    { name: "text", label: "چه شد؟", type: "area", help: "یک لحظهٔ ساختگی. نام مشتری واقعی ننویس." },
    { name: "context", label: "کجا؟", type: "text" },
    { name: "goal", label: "هدف جواب", type: "text" },
    {
      name: "base", label: "تمرین اصلی", type: "group",
      fields: [
        { name: "question", label: "سؤال", type: "text", en: true, help: "اگر متن سؤال عوض شود، شمارهٔ نسخه‌اش بالا می‌رود و جواب‌های قبلی به نسخهٔ قبلی وصل می‌مانند." },
        { name: "hint", label: "راهنما", type: "text", optional: true },
        { name: "sample", label: "جواب نمونه", type: "area", en: true, optional: true },
        { name: "targetPhrase", label: "عبارت هدف", type: "text", en: true, optional: true },
      ],
    },
    {
      name: "transfers", label: "سؤال‌های تازه برای سنجش انتقال", type: "list", one: "سؤال", ids: true,
      help: "باید موقعیتی تازه باشد، نه همان سؤال با کلمه‌های دیگر.",
      fields: [
        { name: "question", label: "سؤال", type: "text", en: true },
        { name: "goal", label: "هدف جواب", type: "text" },
      ],
    },
  ],
  deck: [
    { name: "name", label: "نام بسته", type: "text" },
    {
      name: "cards", label: "کارت‌ها", type: "list", one: "کارت", ids: true,
      fields: [
        { name: "front", label: "روی کارت", type: "text" },
        { name: "back", label: "پشت کارت", type: "text", en: true },
        { name: "example", label: "مثال", type: "text", en: true, optional: true },
        { name: "fa", label: "معنی یا نکتهٔ فارسی", type: "text", optional: true },
      ],
    },
  ],
  word: [
    { name: "headword", label: "کلمه", type: "text", en: true },
    { name: "pos", label: "نقش", type: "select", options: POS },
    { name: "ipa", label: "تلفظ (IPA)", type: "text", en: true, optional: true },
    { name: "fa", label: "معنی فارسی", type: "lines", help: "هر معنی در یک خط." },
    { name: "definition", label: "تعریف انگلیسی", type: "text", en: true },
    { name: "example", label: "مثال", type: "text", en: true },
    { name: "exampleFa", label: "ترجمهٔ مثال", type: "text" },
    { name: "frequency", label: "چقدر شنیده می‌شود؟", type: "select", options: FREQUENCY_FA },
    { name: "topic", label: "موضوع", type: "text", optional: true, help: "مثل: جلسه، پروژه، خانه. زبان‌آموز با آن فیلتر می‌کند." },
    { name: "frequencyNote", label: "کجا بیشتر شنیده می‌شود؟", type: "text", optional: true },
    {
      name: "synonyms", label: "کلمه‌های نزدیک", type: "list", one: "کلمه",
      fields: [
        { name: "word", label: "کلمه", type: "text", en: true },
        { name: "fa", label: "معنی", type: "text" },
        { name: "difference", label: "فرقش چیست؟", type: "text" },
      ],
    },
    {
      name: "related", label: "کلمه‌های مرتبط", type: "list", one: "کلمه",
      fields: [
        { name: "word", label: "کلمه", type: "text", en: true },
        { name: "fa", label: "معنی", type: "text" },
      ],
    },
  ],
  intent: [
    { name: "title", label: "منظور", type: "text", help: "مثل: می‌خواهم پاستا بخورم" },
    {
      name: "variants", label: "مخاطب‌ها", type: "list", one: "مخاطب",
      fields: [
        { name: "audience", label: "مخاطب", type: "text" },
        { name: "en", label: "جملهٔ انگلیسی", type: "text", en: true },
        { name: "fa", label: "جملهٔ فارسی", type: "text" },
        { name: "tone", label: "لحن", type: "text" },
        { name: "why", label: "چرا این جمله؟", type: "text" },
        { name: "note", label: "نکته", type: "text", optional: true },
      ],
    },
  ],
  partner: [
    { name: "name", label: "نام", type: "text", en: true, help: "شخصیت ساختگی باشد، نه آدم واقعی." },
    { name: "role", label: "نقش", type: "text" },
    { name: "city", label: "شهر", type: "text", optional: true },
    { name: "accent", label: "لهجه", type: "select", options: ACCENT_FA },
    { name: "formality", label: "لحن", type: "select", options: FORMALITY_FA },
    { name: "slang", label: "از اصطلاح خودمانی استفاده کند", type: "check" },
    { name: "correction", label: "کی اصلاح کند؟", type: "select", options: CORRECTION_FA },
    { name: "about", label: "معرفی کوتاه", type: "text" },
    { name: "interests", label: "علاقه‌ها", type: "text", optional: true },
    { name: "opener", label: "جملهٔ شروع", type: "area", en: true },
    { name: "instructions", label: "دستور رفتار برای مدل", type: "area", en: true },
  ],
};

export type Data = Record<string, unknown>;

export function blank(fields: Field[]): Data {
  const d: Data = {};
  for (const f of fields)
    d[f.name] =
      f.type === "group" ? blank(f.fields)
      : f.type === "list" || f.type === "lines" ? []
      : f.type === "check" ? false
      : f.type === "select" ? Object.keys(f.options)[0]
      : "";
  return d;
}

/** Tidy the form before it is checked: drop empty optional text and blank lines. */
export function clean(fields: Field[], d: Data): Data {
  const out: Data = { ...d };
  for (const f of fields) {
    const v = d[f.name];
    if (f.type === "group") out[f.name] = clean(f.fields, v as Data);
    else if (f.type === "list") out[f.name] = (v as Data[]).map((x) => clean(f.fields, x));
    else if (f.type === "lines") out[f.name] = (v as string[]).map((x) => x.trim()).filter(Boolean);
    else if (f.optional && typeof v === "string" && !v.trim()) delete out[f.name];
  }
  return out;
}
