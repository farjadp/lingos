import { makeDump, TABLES, type Dump } from "@lingos/core";
import { applyContent, hide, NO_READY } from "./content";
import { db } from "./db";

export async function exportAll(): Promise<Dump> {
  const data: Dump["data"] = {};
  let from: Dump["contentFrom"];
  await db.transaction("r", db.tables, async () => {
    for (const t of TABLES) data[t] = await db.table(t).toArray();
    from = (await db.cache.get("content"))?.from;
  });
  return { ...makeDump(data), ...(from === "app" && { contentFrom: from }) };
}

/**
 * Replace everything with the backup, in one transaction. If the app brought the ready-made items in the file, they get
 * its newer text at once. If not, or if the file does not say, they count as the owner's: the app's content no longer
 * replaces or removes anything here.
 */
export async function restoreAll(d: Dump) {
  await db.transaction("rw", db.tables, async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      const rows = d.data[t];
      if (rows?.length) await db.table(t).bulkAdd(rows);
    }
    const kept = await db.cache.get("content");
    if (kept?.from !== "app") return;
    if (d.contentFrom === "app") await applyContent(kept.value, "app");
    else await db.cache.put({ ...kept, from: "server" });
  });
}

/**
 * Ready-made content stays away too, until the learner asks for it or a server brings new items.
 * The key and the last typed card are not in the database, so they go here.
 */
export async function wipeAll() {
  await db.transaction("rw", db.tables, async () => {
    const content = (await db.cache.get("content"))?.value;
    const ids = content ? [...content.situation, ...content.deck].map((x) => x.id) : [];
    for (const t of TABLES) await db.table(t).clear();
    await hide(...ids);
    await db.meta.put({ key: NO_READY, value: true });
  });
  for (const store of [localStorage, sessionStorage])
    for (const k of Object.keys(store)) if (k.startsWith("lingos")) store.removeItem(k);
}
