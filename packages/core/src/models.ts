import type { AiService } from "./ai";

/** Where a learner or the owner gets a key. */
export const AI_KEY_PAGE: Record<AiService, string> = {
  openai: "https://platform.openai.com/api-keys",
  gemini: "https://aistudio.google.com/apikey",
  anthropic: "https://platform.claude.com/settings/keys",
};

/** The kinds of model the app needs. */
export type AiSlot = "chat" | "analysis" | "vision" | "voice";

/**
 * Picks a strong model from the service's own live list, so a newer version wins with no code change.
 * `order` is by quality. Chat starts from the second family: nearly as good, and the learner is waiting.
 * Dated copies, previews and anything these patterns do not know are never picked, only offered.
 */
const FAMILY: Record<AiService, { id: RegExp; familyFirst: boolean; order: string[] }> = {
  openai: { id: /^gpt-(\d+)(?:\.(\d+))?-(astra|sol|terra|luna)$/, familyFirst: false, order: ["astra", "sol", "terra", "luna"] },
  gemini: { id: /^gemini-(\d+)(?:\.(\d+))?-(pro|flash)$/, familyFirst: false, order: ["pro", "flash"] },
  anthropic: { id: /^claude-(opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?$/, familyFirst: true, order: ["opus", "sonnet", "haiku"] },
};

export function bestModel(p: AiService, slot: AiSlot, ids: string[]): string {
  if (slot === "voice" && p === "openai") return voiceModels(p, ids)[0] ?? "";
  const { id: pattern, familyFirst, order } = FAMILY[p];
  const wanted = slot === "chat" ? [order[1], order[0], ...order.slice(2)] : order;
  const known = ids.flatMap((id) => {
    const m = pattern.exec(id);
    if (!m) return [];
    const [family, major, minor] = familyFirst ? [m[1], m[2], m[3]] : [m[3], m[1], m[2]];
    return [{ id, rank: [Number(major), -wanted.indexOf(family), Number(minor ?? 0)] }];
  });
  known.sort((a, b) => b.rank[0] - a.rank[0] || b.rank[1] - a.rank[1] || b.rank[2] - a.rank[2]);
  return known[0]?.id ?? "";
}

/** Models that cannot do these jobs (sound, pictures, search) and dated copies only make the list long. */
const OTHER_JOB = /embed|tts|audio|realtime|live|transcri|whisper|image|dall-e|moderation|sora|veo|search|research|codex|robotics|computer|instruct|babbage|davinci|aqa|banana|lyria|-\d{4}-\d{2}-\d{2}$/;
/** Speech to text at OpenAI: the plain family first, the newest of it, then small and old ones. Gemini hears with its normal models. */
export function voiceModels(p: AiService, ids: string[]): string[] {
  if (p !== "openai") return p === "gemini" ? textModels(ids) : [];
  const rank = (id: string) => (id === "gpt-transcribe" || /^gpt-\d+(\.\d+)?-transcribe$/.test(id) ? 0 : id === "gpt-4o-transcribe" ? 1 : /mini/.test(id) ? 2 : 3);
  return ids.filter((id) => /transcribe|^whisper/.test(id) && !/diarize|realtime|live|-\d{4}-\d{2}-\d{2}$/.test(id))
    .sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, "en", { numeric: true }));
}
export const textModels = (ids: string[]) =>
  ids.filter((id) => !OTHER_JOB.test(id)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
