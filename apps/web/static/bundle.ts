import { CONTENT_KINDS, emptyBundle, isContentKind, parseBundle } from "../../../packages/core/src/content";
import { DEFAULT_CONTENT } from "../../../packages/core/src/default-content";

const stop = (why: string): never => { throw new Error(`static/content.json ${why}`); };
function read(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    return stop(`is not JSON: ${(e as Error).message}`);
  }
}

/** The same shape as the server's /api/content. `text` is content.json, if there is one. A list that is missing or broken
 * would take ready-made items away from the learner's devices, so the build stops. */
export function contentFor(text?: string): string {
  const all = text === undefined ? DEFAULT_CONTENT : read(text);
  if (!all || typeof all !== "object" || Array.isArray(all)) return stop("is not a list of content for each kind.");
  if ("format" in all && "items" in all) stop("is the admin panel's export itself. Run: node apps/web/static/content.mjs <exported file>");
  const raw = all as Record<string, unknown>;
  for (const k of Object.keys(raw)) if (!isContentKind(k)) stop(`has a wrong kind: "${k}" is not known. Use ${CONTENT_KINDS.join(", ")}.`);
  for (const k of CONTENT_KINDS) {
    const list = raw[k];
    if (!Array.isArray(list)) return stop(`has a wrong shape: "${k}" is not a list.`);
    list.forEach((item, i) => {
      if (!parseBundle({ ...emptyBundle(), [k]: [item] })[k].length) stop(`has a broken "${k}" item: ${typeof item?.id === "string" ? item.id : `number ${i + 1}`}`);
    });
  }
  const good = parseBundle(raw);
  if (!good.situation.length && !good.word.length) stop("is empty.");
  return JSON.stringify(good);
}
