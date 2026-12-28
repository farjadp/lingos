import { openDatabaseAsync } from "expo-sqlite";
import { sqliteDriver } from "./sqlite-driver";

export const openDriver = async () => sqliteDriver(await openDatabaseAsync("lingos.db"));
