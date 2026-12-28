import type { ContentFrom } from "./sync";
import { TABLES, type TableName } from "./types";

export const BACKUP_FORMAT = "lingos-backup";
/** 1: first web version. 2: adds chats and messages. 3: adds pictures on cards. 4: adds sounds on cards. */
export const BACKUP_VERSION = 4;

export type Dump = {
  format: string;
  version: number;
  exportedAt: string;
  /** Where the ready-made items in this file come from. Missing: unknown, so they count as the owner's. */
  contentFrom?: ContentFrom;
  data: Partial<Record<TableName, Record<string, unknown>[]>>;
};

export function makeDump(data: Dump["data"], now = new Date()): Dump {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

/** Throws an Error with a Persian message that can be shown to the user. */
export function parseBackup(text: string): Dump {
  let d: Dump;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error("این فایل JSON معتبر نیست.");
  }
  if (d?.format !== BACKUP_FORMAT || !d.data || typeof d.data !== "object")
    throw new Error("این فایل پشتیبان LingOS نیست.");
  if (d.version > BACKUP_VERSION)
    throw new Error("این فایل با نسخهٔ جدیدتری ساخته شده است.");
  for (const t of TABLES) {
    const rows = d.data[t];
    if (rows === undefined) continue;
    const key = t === "meta" ? "key" : "id";
    if (
      !Array.isArray(rows) ||
      rows.some((r) => !r || typeof r !== "object" || typeof r[key] !== "string")
    )
      throw new Error(`بخش ${t} در فایل خراب است.`);
  }
  return d;
}

export function countRows(d: Dump) {
  return Object.fromEntries(TABLES.map((t) => [t, d.data[t]?.length ?? 0])) as Record<
    TableName,
    number
  >;
}
