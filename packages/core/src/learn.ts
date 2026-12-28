import type { PartnerContent } from "./content";
import { dayKey, streak } from "./format";
import type { Attempt, Card, Exercise, ReviewEvent } from "./types";

/** Rules and lists that web and mobile must agree on. */

export const CONTEXTS = ["جلسه با مشتری", "جلسهٔ تیم", "گزارش مدیریتی", "بازبینی فنی", "روزمره"];
export const AUDIENCES = ["مشتری", "هم‌تیمی", "مدیر", "دوست صمیمی", "همسر", "مادر", "گارسون رستوران"];
export const SCORES: { v: 0 | 1 | 2; t: string }[] = [
  { v: 0, t: "پاسخ مرتبطی شکل نگرفت" },
  { v: 1, t: "ناقص بود یا راهنما لازم شد" },
  { v: 2, t: "مستقل، با دلیل و پیشنهاد روشن" },
];

export function todaySummary(
  d: { cards: Card[]; exercises: Exercise[]; attempts: Attempt[]; reviews: ReviewEvent[] },
  now = new Date(),
) {
  const due = d.cards.filter((c) => new Date(c.due) <= now);
  const done = new Set(d.attempts.map((a) => a.exerciseId));
  const baseDone = new Set(d.attempts.filter((a) => a.kind === "base").map((a) => a.situationId));
  const exercises = [...d.exercises].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // A transfer test opens only after its base exercise was answered.
  const next =
    exercises.find((e) => e.kind === "transfer" && !done.has(e.id) && baseDone.has(e.situationId)) ??
    exercises.find((e) => e.kind === "base" && !done.has(e.id));
  const times = [...d.attempts.map((a) => a.createdAt), ...d.reviews.map((r) => r.reviewedAt)];
  return {
    due: due.length,
    fresh: due.filter((c) => c.fsrs.state === 0).length,
    learning: due.filter((c) => c.fsrs.state === 1 || c.fsrs.state === 3).length,
    next,
    streak: streak(times, now),
    returning: times.length > 0 && !times.some((t) => dayKey(new Date(t)) === dayKey(now)),
  };
}

/** A transfer test less than 20 hours after the base exercise measures short-term memory. */
export function isTooSoon(exercise: Exercise, attempts: Attempt[], now = new Date()): boolean {
  if (exercise.kind !== "transfer") return false;
  const last = attempts
    .filter((a) => a.kind === "base" && a.situationId === exercise.situationId)
    .reduce((m, a) => (a.createdAt > m ? a.createdAt : m), "");
  return last !== "" && now.getTime() - new Date(last).getTime() < 20 * 3600 * 1000;
}

export function progress(attempts: Attempt[], reviews: ReviewEvent[], now = new Date()) {
  const tests = attempts.filter((a) => a.kind === "transfer" && a.transferScore !== undefined);
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
  const week = reviews.filter((r) => r.reviewedAt >= weekAgo);
  const old = week.filter((r) => r.before.state === 2);
  return {
    tests: tests.length,
    independent: tests.filter((a) => a.transferScore === 2 && !a.usedHint).length,
    week: week.length,
    old: old.length,
    remembered: old.filter((r) => r.rating > 1).length,
  };
}

export const BLANK_PARTNER: PartnerContent = {
  name: "", role: "", accent: "US", formality: "neutral", slang: false, correction: "on_request",
  about: "هم‌صحبت خودت", interests: "", opener: "", instructions: "",
};

/** Fill what the learner left empty. */
export const completePartner = (p: PartnerContent): PartnerContent => ({
  ...p,
  opener: p.opener.trim() || "Hi! What would you like to talk about today?",
  instructions: p.instructions.trim() || "Be a friendly partner. Keep turns short and ask one question at a time.",
});

const PRIVATE_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)$/i;

/**
 * Clean a server address typed by the learner. Returns null if it cannot be used.
 * Plain http is allowed only inside a home or office network, because the access key travels with it.
 */
export function serverAddress(input: string): string | null {
  const m = /^(?:(https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?\/?$/i.exec(input.trim());
  if (!m || !m[2].replace(/\./g, "")) return null;
  const host = m[2].toLowerCase();
  const local = PRIVATE_HOST.test(host);
  const scheme = m[1]?.toLowerCase() ?? (local ? "http" : "https");
  if (scheme === "http" && !local) return null;
  if (!local && !host.includes(".")) return null;
  if (m[3] && Number(m[3]) > 65535) return null;
  return `${scheme}://${host}${m[3] ? `:${m[3]}` : ""}`;
}
