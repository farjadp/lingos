import type { Driver, Op } from "./store";

/** The part of expo-sqlite that we use. Tests give it Node's own SQLite. */
export interface Sql {
  execAsync(sql: string): Promise<unknown>;
  runAsync(sql: string, params: string[]): Promise<unknown>;
  getAllAsync<T>(sql: string): Promise<T[]>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

const BATCH = 100;

export async function sqliteDriver(db: Sql): Promise<Driver> {
  await db.execAsync(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS rows (tbl TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (tbl, id));
    PRAGMA user_version = 1;`);
  return {
    load: () => db.getAllAsync("SELECT tbl, json FROM rows ORDER BY rowid"),
    write: (ops) =>
      db.withTransactionAsync(async () => {
        for (let i = 0; i < ops.length; ) {
          const op = ops[i];
          if (op.type === "clear") {
            await db.runAsync("DELETE FROM rows WHERE tbl = ?", [op.table]);
            i++;
          } else if (op.type === "del") {
            await db.runAsync("DELETE FROM rows WHERE tbl = ? AND id = ?", [op.table, op.id]);
            i++;
          } else {
            // An update keeps its rowid, so lists have the same order after a restart.
            const puts: Extract<Op, { type: "put" }>[] = [];
            for (; i < ops.length && puts.length < BATCH; i++) {
              const p = ops[i];
              if (p.type !== "put") break;
              puts.push(p);
            }
            await db.runAsync(
              `INSERT INTO rows (tbl, id, json) VALUES ${puts.map(() => "(?, ?, ?)").join(", ")}
               ON CONFLICT (tbl, id) DO UPDATE SET json = excluded.json`,
              puts.flatMap((p) => [p.table, p.id, p.json]),
            );
          }
        }
      }),
  };
}
