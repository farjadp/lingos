import { useSyncExternalStore } from "react";

/** One question before something that cannot be undone. The answer is "no" unless the learner presses the "yes" button. */
export interface Question {
  title: string;
  text?: string;
  /** What the "yes" button does, as a verb: «حذف کن». */
  yes: string;
  no?: string;
  /** Something is lost after a yes. */
  danger?: boolean;
}

/** The number tells two equal questions apart. */
export type OpenQuestion = Question & { id: number };

let count = 0;
let open: { q: OpenQuestion; done: (yes: boolean) => void } | null = null;
const screens = new Set<() => void>();
const tell = () => screens.forEach((f) => f());

/**
 * Shows the question and waits. Use it in place of `confirm()`, and always with `await`: the promise itself is not a yes.
 * With no place to show it, or while another question is open, the answer is "no" at once.
 */
export function ask(question: Question): Promise<boolean> {
  if (open || screens.size === 0) return Promise.resolve(false);
  return new Promise((done) => {
    // A new object, so a late event can never answer the next question.
    open = { q: { ...question, id: ++count }, done };
    tell();
  });
}

/** Only the first answer to the question that is open now counts. */
export function answer(q: OpenQuestion, yes: boolean) {
  if (open?.q !== q) return;
  const { done } = open;
  open = null;
  tell();
  done(yes === true);
}

export const openQuestion = () => open?.q ?? null;
export function onQuestion(f: () => void) {
  screens.add(f);
  return () => {
    screens.delete(f);
    if (open && screens.size === 0) answer(open.q, false);
  };
}
export const useQuestion = () => useSyncExternalStore(onQuestion, openQuestion, () => null);
