import type { Driver } from "./store";

/** Only for testing the mobile app in a browser. The real web app is apps/web. */
const KEY = "lingos-mobile";
export const openDriver = async (): Promise<Driver> => {
  const read = () => JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Record<string, string>>;
  return {
    load: async () => Object.entries(read()).flatMap(([tbl, rows]) => Object.values(rows).map((json) => ({ tbl, json }))),
    write: async (ops) => {
      const all = read();
      for (const op of ops) {
        if (op.type === "clear") all[op.table] = {};
        else if (op.type === "del") delete all[op.table]?.[op.id];
        else (all[op.table] ??= {})[op.id] = op.json;
      }
      localStorage.setItem(KEY, JSON.stringify(all));
    },
  };
};
