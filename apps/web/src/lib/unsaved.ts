import { useEffect } from "react";

/** Work on this page that is in no text field and not saved: a photo, a sound, a recording, an answer of the AI. */
const held = new Set<object>();

/** While `yes`, the learner is asked before the page is thrown away for a new version. */
export function useUnsaved(yes: boolean) {
  useEffect(() => {
    if (!yes) return;
    const me = {};
    held.add(me);
    return () => void held.delete(me);
  }, [yes]);
}

export const hasUnsaved = () => held.size > 0;
