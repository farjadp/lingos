import { describe, expect, it } from "vitest";
import { ERRORS } from "./sync-box";
import type { SyncProblem, SyncStatus } from "./sync-client";
import { codeProblem, conflictText, missingLines, SYNC_TEXT, syncNotes, syncProblem } from "./sync-text";

const fine: SyncStatus = {
  connection: "connected", syncing: false, storage: "fine", newCodeNeeded: false, codeToWrite: false, waiting: 0, conflicts: 0, filesOnlyHere: 0, unreadable: 0, clockWarning: false,
};
const all = (x: unknown): string[] => (typeof x === "string" ? [x] : Object.values(x as object).flatMap(all));

describe("sync texts", () => {
  it("has a sentence for every problem", () => {
    const more: SyncProblem[] = ["no_crypto", "wrong_code", "cannot_open", "damaged", "newer_box", "no_network", "already_connected", "wrong_address", "new_code_needed"];
    for (const code of [...(Object.keys(ERRORS) as SyncProblem[]), ...more]) expect(syncProblem(code), code).toMatch(/[آ-ی].*\.$/);
    expect(syncProblem("already_used", "گوشی")).toContain("«گوشی»");
  });
  it("speaks to one person, with Persian letters", () => {
    for (const s of all(SYNC_TEXT)) {
      expect(s).not.toMatch(/شما|[يك]|[0-9]|می [آ-ی]|—/);
    }
  });
  it("names the wrong group, what is gone, and both sides of a card", () => {
    expect(codeProblem({ why: "typo", groups: [2, 4] })).toContain("گروه ۲ و ۴");
    expect(missingLines({ cards: { gone: 12, of: 40 } })).toEqual(["۱۲ کارت از ۴۰"]);
    expect(conflictText({ front: "deadline", back: "مهلت" })).toBe("deadline\nمهلت");
  });
  it("is quiet when all is well, and says a full server once", () => {
    expect(syncNotes(fine)).toEqual([]);
    expect(syncNotes({ ...fine, problem: "server_full", storage: "full", waiting: 3 })).toHaveLength(2);
  });
});
