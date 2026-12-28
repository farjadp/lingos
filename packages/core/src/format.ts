const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** Persian digits. Done by hand because React Native's Intl support varies. */
export const fa = (n: number) =>
  String(n)
    .replace(/\d/g, (d) => FA_DIGITS[Number(d)])
    .replace(".", "٫");

/** "۱۰ دقیقه", "۳ روز": time from now until a due date. */
export function untilLabel(due: Date, now = new Date()): string {
  const min = Math.max(1, Math.round((due.getTime() - now.getTime()) / 60000));
  if (min < 60) return `${fa(min)} دقیقه`;
  const h = Math.round(min / 60);
  if (h < 24) return `${fa(h)} ساعت`;
  const d = Math.round(h / 24);
  if (d < 31) return `${fa(d)} روز`;
  const m = Math.round(d / 30);
  if (m < 12) return `${fa(m)} ماه`;
  return `${fa(Math.round((d / 365) * 10) / 10)} سال`;
}

/** Stored in UTC, shown in the device time zone. */
export function dateLabel(iso: string): string {
  return new Date(iso).toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Days in a row with practice, ending today or yesterday. */
export function streak(times: string[], now = new Date()): number {
  const days = new Set(times.map((t) => dayKey(new Date(t))));
  const d = new Date(now);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
