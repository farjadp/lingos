import { STEP_FA, todayPlan, weekPlan } from "@lingos/core";
import { router } from "expo-router";
import { Btn } from "@/ui";
import { useContent, useStore } from "./app";
import { getFocus, getKnown, getPerDay } from "./data";

/** Today's short path, and how to open each step. */
export function useToday() {
  const s = useStore();
  const { word } = useContent();
  const o = { perDay: getPerDay(s), focus: getFocus(s) };
  const data = {
    cards: s.all("cards"), reviews: s.all("reviews"), situations: s.all("situations"), exercises: s.all("exercises"), attempts: s.all("attempts"),
    words: word, known: getKnown(s), wordsDay: s.get("meta", "wordsDay")?.value,
  };
  const plan = todayPlan(data, o);
  const go = (key: keyof typeof STEP_FA) => {
    if (key === "review") router.navigate("/review");
    else if (key === "words") router.navigate("/new-words");
    else if (plan.exercise) router.navigate(`/run?id=${plan.exercise.id}`);
    else router.navigate("/practice");
  };
  return {
    ...plan, ...o, go, week: () => weekPlan(data, o), contexts: [...new Set(data.situations.map((x) => x.context))],
    /** Nothing done yet: the first screen explains the plan. */
    first: data.reviews.length + data.attempts.length === 0 && !data.wordsDay,
  };
}

/** At the end of a step: the next one, or the end of the day. */
export default function NextStep({ after }: { after?: keyof typeof STEP_FA }) {
  const day = useToday();
  const next = day.steps.find((x) => !x.done && x.key !== after);
  return next ? <Btn onPress={() => day.go(next.key)}>قدم بعدی: {STEP_FA[next.key]}</Btn> : <Btn onPress={() => router.navigate("/")}>بازگشت به امروز</Btn>;
}
