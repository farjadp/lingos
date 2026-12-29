import { TABLES, type DeviceRows, type SyncDb } from "@lingos/core";
import { contentAgain, dropUnusedPictures } from "./data";
import type { Store, Table } from "./store";

const BOOK = "book";

/** The learner's tables and what sync remembers, in one transaction of the phone's database. */
export function syncDb(s: Store): SyncDb {
  return {
    transaction: (withRows, work) =>
      s.mutate((tx) => {
        const rows = withRows
          ? (Object.fromEntries(TABLES.map((t) => [t, t === "media" ? tx.all(t).map(({ id }) => ({ id })) : tx.all(t)])) as unknown as DeviceRows)
          : {};
        const { out, book, changes } = work(rows, tx.get("sync", BOOK)?.value);
        for (const [t, ids] of Object.entries(changes?.del ?? {})) tx.del(t as Table, ...ids);
        for (const [t, list] of Object.entries(changes?.put ?? {})) tx.put(t as Table, ...(list as never[]));
        // A card that was deleted on another device takes its pictures and sounds along.
        if (changes?.del.cards || changes?.put.cards) dropUnusedPictures(tx);
        if (book === null) tx.del("sync", BOOK);
        else if (book) tx.put("sync", { key: BOOK, value: book });
        return out;
      }),
    file: async (id) => s.get("media", id)?.data,
    saveFile: (id, data) => s.mutate((tx) => tx.put("media", { id, data })),
    applyContent: () => contentAgain(s),
  };
}
