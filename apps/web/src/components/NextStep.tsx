"use client";

import { Link } from "@/lib/nav";
import { STEP_FA } from "@lingos/core";
import { useToday } from "@/lib/plan";

/** At the end of a step: the next one, or the end of the day. */
export default function NextStep({ after }: { after?: "review" | "words" | "practice" }) {
  const day = useToday();
  if (!day) return null;
  const next = day.steps.find((s) => !s.done && s.key !== after);
  return next ? (
    <Link className="btn" href={day.href[next.key]}>قدم بعدی: {STEP_FA[next.key]}</Link>
  ) : (
    <Link className="btn" href="/">بازگشت به امروز</Link>
  );
}
