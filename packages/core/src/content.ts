import { z } from "zod";

/** Shared content, written in the admin panel and read by web and mobile. */

const req = z.string().trim().min(1, "این بخش لازم است");
const opt = z.string().trim().optional();

export const situationSchema = z.object({
  text: req,
  context: req,
  goal: req,
  base: z.object({
    question: req,
    hint: opt,
    sample: opt,
    targetPhrase: opt,
    version: z.number().int().min(1).default(1),
  }),
  transfers: z
    .array(
      z.object({
        id: z.string().min(1),
        question: req,
        goal: req,
        version: z.number().int().min(1).default(1),
      }),
    )
    .default([]),
});

export const deckSchema = z.object({
  name: req,
  cards: z
    .array(
      z.object({ id: z.string().min(1), front: req, back: req, example: opt, fa: opt }),
    )
    .min(1, "دست‌کم یک کارت لازم است"),
});

export const FREQUENCIES = ["common", "occasional", "rare"] as const;
export const FREQUENCY_FA: Record<(typeof FREQUENCIES)[number], string> = {
  common: "رایج",
  occasional: "گاه‌به‌گاه",
  rare: "کم‌کاربرد",
};

export const wordSchema = z.object({
  headword: req,
  pos: req,
  ipa: opt,
  fa: z.array(req).min(1, "دست‌کم یک معنی فارسی لازم است"),
  definition: req,
  example: req,
  exampleFa: req,
  frequency: z.enum(FREQUENCIES),
  frequencyNote: opt,
  /** A group the learner can pick, such as "جلسه" or "آشپزخانه". */
  topic: opt,
  synonyms: z.array(z.object({ word: req, fa: req, difference: req })).default([]),
  related: z.array(z.object({ word: req, fa: req })).default([]),
});

export const intentSchema = z.object({
  title: req,
  variants: z
    .array(z.object({ audience: req, en: req, fa: req, tone: req, why: req, note: opt }))
    .min(2, "دست‌کم دو مخاطب لازم است"),
});

export const ACCENTS = ["US", "UK", "AU"] as const;
export const ACCENT_FA: Record<(typeof ACCENTS)[number], string> = {
  US: "آمریکایی",
  UK: "بریتانیایی",
  AU: "استرالیایی",
};
export const CORRECTIONS = ["each_turn", "end", "on_request"] as const;
export const CORRECTION_FA: Record<(typeof CORRECTIONS)[number], string> = {
  each_turn: "بعد از هر پاسخ",
  end: "در پایان جلسه",
  on_request: "فقط به درخواست من",
};
export const FORMALITIES = ["casual", "neutral", "formal"] as const;
export const FORMALITY_FA: Record<(typeof FORMALITIES)[number], string> = {
  casual: "خودمانی",
  neutral: "معمولی",
  formal: "رسمی",
};

export const partnerSchema = z.object({
  name: req,
  role: req,
  city: opt,
  accent: z.enum(ACCENTS),
  formality: z.enum(FORMALITIES),
  slang: z.boolean().default(false),
  correction: z.enum(CORRECTIONS),
  about: req,
  interests: opt,
  opener: req,
  instructions: req,
});

export const CONTENT_SCHEMAS = {
  situation: situationSchema,
  deck: deckSchema,
  word: wordSchema,
  intent: intentSchema,
  partner: partnerSchema,
} as const;

export type ContentKind = keyof typeof CONTENT_SCHEMAS;
export const CONTENT_KINDS = Object.keys(CONTENT_SCHEMAS) as ContentKind[];
export const isContentKind = (k: string): k is ContentKind => k in CONTENT_SCHEMAS;

export type SituationContent = z.infer<typeof situationSchema>;
export type DeckContent = z.infer<typeof deckSchema>;
export type WordContent = z.infer<typeof wordSchema>;
export type IntentContent = z.infer<typeof intentSchema>;
export type PartnerContent = z.infer<typeof partnerSchema>;

export interface ContentMap {
  situation: SituationContent;
  deck: DeckContent;
  word: WordContent;
  intent: IntentContent;
  partner: PartnerContent;
}

export type Published<K extends ContentKind = ContentKind> = { id: string } & ContentMap[K];

/** What /api/content returns, and what is bundled in the apps for offline use. */
export type ContentBundle = { [K in ContentKind]: Published<K>[] };

export function contentTitle(kind: ContentKind, data: unknown): string {
  const d = data as Record<string, unknown> & { base?: { question?: string } };
  const t = {
    situation: d.base?.question,
    deck: d.name,
    word: d.headword,
    intent: d.title,
    partner: d.name,
  }[kind];
  return typeof t === "string" && t ? t : "بدون عنوان";
}

export function emptyBundle(): ContentBundle {
  return { situation: [], deck: [], word: [], intent: [], partner: [] };
}

/** Check a bundle from the network. Bad items are dropped, not fatal. */
export function parseBundle(raw: unknown): ContentBundle {
  const out = emptyBundle();
  if (!raw || typeof raw !== "object") return out;
  for (const kind of CONTENT_KINDS) {
    const list = (raw as Record<string, unknown>)[kind];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = (item as { id?: unknown })?.id;
      const p = CONTENT_SCHEMAS[kind].safeParse(item);
      if (typeof id === "string" && p.success)
        (out[kind] as unknown[]).push({ id, ...p.data });
    }
  }
  return out;
}

/**
 * Raise the version of any question whose text changed, so old answers stay
 * tied to the wording the learner actually saw.
 */
export function bumpQuestionVersions(
  next: SituationContent,
  prev?: SituationContent,
): SituationContent {
  const bump = (q: string, old?: { question: string; version: number }) =>
    !old ? 1 : old.question === q ? old.version : old.version + 1;
  return {
    ...next,
    base: { ...next.base, version: bump(next.base.question, prev?.base) },
    transfers: next.transfers.map((t) => ({
      ...t,
      version: bump(t.question, prev?.transfers.find((p) => p.id === t.id)),
    })),
  };
}

/** The learner's own 13th partner starts from this. */
export const CUSTOM_PARTNER_ID = "custom";
