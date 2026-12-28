import { makeDump, TABLES, type Dump } from "@lingos/core";
import { hide } from "./content";
import { db } from "./db";

export async function exportAll(): Promise<Dump> {
  const data: Dump["data"] = {};
  await db.transaction("r", db.tables, async () => {
    for (const t of TABLES) data[t] = await db.table(t).toArray();
  });
  return makeDump(data);
}

/** Replace everything with the backup, in one transaction. */
export async function restoreAll(d: Dump) {
  await db.transaction("rw", db.tables, async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      const rows = d.data[t];
      if (rows?.length) await db.table(t).bulkAdd(rows);
    }
  });
}

/** Ready-made content stays away too, until the learner asks for it. */
export async function wipeAll() {
  await db.transaction("rw", db.tables, async () => {
    const content = (await db.cache.get("content"))?.value;
    const ids = content ? [...content.situation, ...content.deck].map((x) => x.id) : [];
    for (const t of TABLES) await db.table(t).clear();
    await hide(...ids);
  });
}
