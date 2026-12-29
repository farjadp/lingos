import { DEFAULT_CONTENT } from "../../../packages/core/src/default-content";
import { expect, it } from "vitest";
import { contentFor } from "./bundle";

const changed = (change: object) => JSON.stringify({ ...DEFAULT_CONTENT, ...change });

it("takes good content, and the starter content without a file", () => {
  expect(JSON.parse(contentFor()).word).toHaveLength(DEFAULT_CONTENT.word.length);
  expect(contentFor(changed({ partner: [] }))).toContain('"partner":[]');
});

// Each of these could take ready-made items away from the learner's devices, or stop the build with no reason.
it.each([
  ["text that is not JSON", "{ no", /content\.json is not JSON/],
  ["null", "null", /content\.json is not a list of content/],
  ["a list", "[]", /content\.json is not a list of content/],
  ["the export itself", JSON.stringify({ format: "lingos-content", items: [] }), /content\.json is the admin panel's export.*content\.mjs/],
  ["a kind that is not a list", changed({ word: {} }), /content\.json.*"word" is not a list/],
  ["a kind that is text", changed({ word: "" }), /content\.json.*"word" is not a list/],
  ["a missing kind", changed({ deck: undefined }), /content\.json.*"deck" is not a list/],
  ["a kind with a wrong name", changed({ words: [] }), /content\.json.*"words" is not known/],
  ["a broken item", changed({ word: [...DEFAULT_CONTENT.word, { id: "half-done" }] }), /content\.json.*broken "word" item: half-done/],
  ["an item without an id", changed({ word: [{}] }), /content\.json.*broken "word" item: number 1/],
  ["nothing", JSON.stringify({ situation: [], deck: [], word: [], intent: [], partner: [] }), /content\.json is empty/],
])("stops at %s and names the file", (_, text, message) => {
  expect(() => contentFor(text)).toThrow(message);
});
