import { DatabaseSync } from "node:sqlite";
import type { Sql } from "./sqlite-driver";

/** Same calls as expo-sqlite, on a real SQLite file. Only for tests. */
export function nodeSql(file: string) {
  const db = new DatabaseSync(file);
  const ctl = { failOn: "" };
  const sql: Sql = {
    execAsync: async (q) => db.exec(q),
    runAsync: async (q, p) => {
      if (ctl.failOn && q.startsWith(ctl.failOn)) throw new Error("disk full");
      return db.prepare(q).run(...p);
    },
    getAllAsync: async <T,>(q: string) => db.prepare(q).all() as T[],
    withTransactionAsync: async (fn) => {
      db.exec("BEGIN");
      try {
        await fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return { sql, ctl };
}
