import { hiddenByWipe, makeDump, TABLES, type Dump } from "@lingos/core";
import { applyContent, hiddenIds, NO_READY } from "./content";
import { db } from "./db";
import { disconnectFirst } from "./sync";
import { forget, tellWiped } from "./wiped";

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
 *
 * Never while this device is connected: the rows that are not in the file would look deleted, on every device. Then
 * `addFile` in sync.ts joins the file instead.
 */
export async function restoreAll(d: Dump) {
  await db.transaction("rw", db.tables, async () => {
    const book = (await db.sync.get("book"))?.value;
    if (book?.vault && !book.removed) throw new Error("connected");
    // After a removal: when this device joins again, it is a new one, and nothing that the file lacks counts as deleted.
    if (book?.removed) await db.sync.clear();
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
 * This device leaves the others first, or they would see all of this as deletes. What sync remembers goes too.
 * Other open windows forget their key and last typed card too. A form that is open there keeps its text.
 */
export async function wipeAll() {
  await disconnectFirst();
  await db.transaction("rw", db.tables, async () => {
    const [situations, decks, cards, before] = await Promise.all([db.situations.toArray(), db.decks.toArray(), db.cards.toArray(), hiddenIds()]);
    const hidden = hiddenByWipe({ situations, decks, cards, hidden: before });
    for (const t of TABLES) await db.table(t).clear();
    await db.sync.clear();
    await db.meta.put({ key: "hidden", value: hidden });
    await db.meta.put({ key: NO_READY, value: true });
  });
  forget();
  tellWiped();
}
