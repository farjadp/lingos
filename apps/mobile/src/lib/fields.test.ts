import { richAct, type RichAction } from "@lingos/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { moved } from "./fields";

/** A web view on a phone: it has its own document, and nobody tells it when another one takes the keyboard. */
function page(onEnter: () => void) {
  const doc = { activeElement: null as unknown };
  const box = {
    focus: () => { if (doc.activeElement !== box) { doc.activeElement = box; onEnter(); } },
    blur: () => { if (doc.activeElement === box) doc.activeElement = null; },
  };
  return {
    tap: box.focus,
    act: (a: RichAction) => { vi.stubGlobal("document", doc); return richAct(box as unknown as HTMLElement, a); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("two rich fields on a phone", () => {
  it("the tools follow the cursor back to the first field, and to a plain field between", () => {
    let at = "front";
    const enter = (n: string) => { const from = at; at = n; moved(boxes, from, at); };
    const front = page(() => enter("front"));
    const back = page(() => enter("back"));
    const boxes = { front: { current: front }, back: { current: back } };
    front.tap();
    back.tap();
    expect(at).toBe("back");
    front.tap();
    expect(at).toBe("front");
    enter("tags");
    front.tap();
    expect(at).toBe("front");
  });
  it("leaving a field whose page has not loaded yet does nothing", () => {
    // Until the page is ready, Expo's ref has no functions.
    expect(() => moved({ front: { current: {} } }, "front", "back")).not.toThrow();
  });
});
